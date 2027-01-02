# 03c. Test Plan & Fixtures — `sound-engine-ui-switcher-dropzone-and-e2e`

> **Epic:** `sound-engine-ui-switcher-dropzone-and-e2e` (`jiwa` — Goal `pluggable-acoustic-soundbanks-and-dynamic-loudness`, Vertical Epic 5 of 5)
> **Upstream Gate:** `02b-epic-prd.md` (`status: approved`, `approved_by: goal-charter:pluggable-acoustic-soundbanks-and-dynamic-loudness`)
> **Stage Owner:** QA Agent (Stage 3B — Black-Box Independent Test Plan & Fixtures)
> **Bounded Domain:** `sound-engine-ui-and-e2e` (Phase 1: UI/wiring/Vitest; Phase 2: Playwright E2E/oracle)

## Black-Box Independence Declaration

This test plan and fixture specification was authored strictly from:
- `docs/epics/sound-engine-ui-switcher-dropzone-and-e2e/02b-epic-prd.md` (human-approved)
- `AGENTS.md`
- `docs/ontology.cue`
- `scripts/goal-pluggable-soundbanks-oracle.sh`

Zero implementation files matching `internal/adapters/*` or `(^|/)src/*` were read or modified during Stage 3B. Every fixture, boundary test, mutant killer, and oracle command serves as an independent verification contract for `SEiT`.

---

## 1. Deterministic Test Fixtures

All binary assets used in unit and Playwright E2E tests **must be synthesized in-memory** during test execution. Zero binary files may be committed under `web/public/audio/**`.

### 1.1 Canonical Engine IDs & Legacy Quality Mapping (`FIX-ENGINE-IDS`)

| `EditorSoundEngineId` | Button `data-testid` | Legacy `playback-quality-select` value | Remote fetch on click? |
| :--- | :--- | :--- | :---: |
| `"fast-offline"` | `sound-engine-mode-fast-offline` | `"fast-offline"` | No |
| `"studio-samples"` | `sound-engine-mode-studio-samples` | `"studio-samples"` | Yes (existing path) |
| `"cc0-acoustic"` | `sound-engine-mode-cc0-acoustic` | `"fast-offline"` | Yes (`**/jiwa-soundbanks/**`) |
| `"soundfont"` | `sound-engine-mode-soundfont` | `"fast-offline"` | Yes (unless local bank active) |

### 1.2 In-Memory CC0 Manifest & WAV Fixtures (`FIX-CC0-MANIFEST`, `FIX-WAV-44`)

- **`FIX-CC0-MANIFEST`** (served at `**/jiwa-soundbanks/cc0/manifest.json` with HTTP `200`, `content-type: application/json`):
  ```json
  {
    "schemaVersion": "1.0",
    "engineId": "cc0-acoustic",
    "license": "CC0-1.0",
    "family": "choir"
  }
  ```
- **`FIX-WAV-44`** (44-byte minimal RIFF/`WAVE` PCM header, `content-type: audio/wav`, synthesized via `Uint8Array`):
  - Bytes `0..3`: `"RIFF"` (`0x52 0x49 0x46 0x46`)
  - Bytes `4..7`: chunk size `36` (little-endian `0x24 0x00 0x00 0x00`)
  - Bytes `8..11`: `"WAVE"` (`0x57 0x41 0x56 0x45`)
  - Bytes `12..15`: `"fmt "` (`0x66 0x6D 0x74 0x20`)
  - Bytes `16..19`: subchunk1 size `16` (`0x10 0x00 0x00 0x00`)
  - Bytes `20..21`: PCM format `1` (`0x01 0x00`)
  - Bytes `22..23`: channels `1` (`0x01 0x00`)
  - Bytes `24..27`: sample rate `44100` (`0x44 0xAC 0x00 0x00`)
  - Bytes `28..31`: byte rate `88200` (`0x88 0x58 0x01 0x00`)
  - Bytes `32..33`: block align `2` (`0x02 0x00`)
  - Bytes `34..35`: bits per sample `16` (`0x10 0x00`)
  - Bytes `36..39`: `"data"` (`0x64 0x61 0x74 0x61`)
  - Bytes `40..43`: data size `0` (`0x00 0x00 0x00 0x00`)

### 1.3 In-Memory Local SoundFont File Fixtures (`FIX-SF-*`)

| Fixture ID | Filename | Size / Content | Expected Pre-Read / Runtime Result |
| :--- | :--- | :--- | :--- |
| `FIX-SF2-VALID` | `test-choir.sf2` | Synthesized minimal valid RIFF/`sfbk` container (INFO/sdta/pdta chunks matching unit parser contract) | Accepted; `loadLocalSoundFont` called; metadata shows filename, `SF2`, preset count, size |
| `FIX-SF3-VALID` | `test-organ.SF3` | Case-insensitive `.SF3` extension, non-empty buffer | Passes extension guard (`/\.(sf2|sf3)$/i`) and invokes `loadLocalSoundFont` |
| `FIX-SF-CORRUPT` | `corrupt-bank.sf2` | `16` bytes `"NOT_A_SOUNDFONT!"` | Passes pre-read size/ext guard; rejected by adapter/loader; error shown in `soundbank-status`; current audio preserved |
| `FIX-SF-EMPTY` | `empty.sf2` | `0` bytes | Rejected pre-read; `loadLocalSoundFont` NOT called; notice shown in `soundbank-status` |
| `FIX-SF-OVERSIZE` | `huge.sf2` | `134_217_729` bytes (`128 MiB + 1 B`, mocked `File.size`) | Rejected pre-read; `loadLocalSoundFont` NOT called; notice shown in `soundbank-status` |
| `FIX-SF-BOUNDARY-MAX` | `max-ok.sf2` | `134_217_728` bytes (exactly `128 MiB`, mocked `File.size`) | Passes pre-read size guard (`<= 128 MiB`) |
| `FIX-SF-BAD-EXT` | `notes.txt` / `choir.wav` | `64` bytes | Rejected pre-read; `loadLocalSoundFont` NOT called; notice shown in `soundbank-status` |
| `FIX-SF-LONG-NAME` | `very-long-cathedral-chamber-choir-rehearsal-edition-2027-v3.sf2` | Valid `.sf2` | Truncated with ellipsis in `soundfont-local-meta`; `0 px` horizontal overflow |

### 1.4 Required `data-testid` & ARIA Contract Fixture (`FIX-DOM-HOOKS`)

| Control | `data-testid` | Required Attributes / Semantics |
| :--- | :--- | :--- |
| Mode group | `sound-engine-group` | `role="group"`, `aria-label="Sound Engine"`, 2x2 grid |
| Mode buttons (x4) | `sound-engine-mode-{fast-offline,studio-samples,cc0-acoustic,soundfont}` | `<button type="button">`, `aria-pressed`, `data-active`, `data-loading` |
| File input | `soundfont-local-file-input` | `<input type="file" accept=".sf2,.sf3">`, accessible label |
| Dropzone | `soundfont-dropzone` | Handles `dragenter`, `dragover`, `dragleave`, `drop` with `preventDefault()` and `.is-dragover` |
| Pick button | `soundfont-local-pick-btn` | Native `<button type="button">` |
| Clear button | `soundfont-local-clear-btn` | Native `<button type="button">`; hidden when no local bank loaded |
| Local metadata | `soundfont-local-meta` | Filename (truncated), format (`SF2`/`SF3`), preset count, size |
| Status banner | `soundbank-status` | `role="status"`, `aria-live="polite"`, `data-engine`, `data-phase`, `data-fallback-reason`, `data-saved-engine` |
| Legacy quality | `playback-quality-select` | Kept when quality callbacks exist; omitted when absent |

### 1.5 Storage, Query & Viewport Fixtures (`FIX-STORAGE`, `FIX-URL`, `FIX-VIEWPORTS`)

- **`FIX-STORAGE`**: Key `"jiwa.soundEngine.v1"`.
  - Pre-seeded valid value: `"cc0-acoustic"` -> displayed in `data-saved-engine="cc0-acoustic"` and optional hint; **0** automatic remote fetches on boot or drawer open.
  - Pre-seeded invalid value: `"bogus-engine"` -> tolerated without throwing; zero remote fetches.
  - Throwing `localStorage` (`getItem`/`setItem` throws `SecurityError`) -> caught cleanly in `try/catch`; switching still succeeds.
- **`FIX-URL`**:
  - Demo boot: `/` -> click `Abide With Me (Demo)` -> assert `.jiwa-page svg g.note` count `>= 20` and positive bounding boxes.
  - Synth lock: `/?audio=synth` -> click `Abide With Me (Demo)` -> attempt engine switch and local `.sf2` drop -> `fast-offline` remains `aria-pressed="true"`, `data-fallback-reason="force-synth-locked"`, `localStorage` untouched, `0` soundbank fetches.
  - Read-only rehearsal link: `/#s=<valid-encoded-score>` -> open Playback Timbre -> score timbre sliders disabled, all sound engine buttons + dropzone + clear + `playback-quality-select` remain enabled.
- **`FIX-VIEWPORTS`**:
  - Desktop: `1440x900` (floating `300px` drawer and docked Arrange inspector).
  - Mobile: `390x844` (mobile drawer; `.jiwa-sound-engine-btn` min-height `>= var(--touch-target-min)`).
  - Assertions: `document.documentElement.scrollWidth <= window.innerWidth + 1`, header height `<= 44px`.
- **`FIX-ERROR-COLLECTOR`** (for simulated HTTP `503` E2E test only):
  - Fail on **every** `pageerror`.
  - Fail on **every** `console.error` **except** Chromium's built-in `Failed to load resource` message matching the intentionally failed `jiwa-soundbanks` URL.

---

## 2. Acceptance Criteria Test Matrix (`AC-1` – `AC-12`)

### AC-1 (US-1): Structural Port & Architecture Boundary
- **Input Fixture:** Static repository state after Phase 1.
- **Expected Output:**
  - `EditorSoundEnginePort` defined structurally in `web/src/editor/adapters/lazyStudioPanels.ts` and structurally assignable from `WebAudioPlayer` without importing `web/src/playback/**`.
  - `web/src/editor/domain/ports.ts` contains **exactly `15`** `export interface` declarations.
  - `web/src/main.ts` passes `pbSoundEngine: playback` and has **zero** case-insensitive matches for `soundfont`, `cc0Acoustic`, or `cc0-acoustic` (including comments).
- **Boundary / Mutant-Killing Cases:**
  - *Mutant 1A (cross-domain import leak):* Importing any file from `web/src/playback/**` inside `web/src/editor/**` violates `docs/ontology.cue` (`web_editor` may only import `web_contracts`).
  - *Mutant 1B (`ports.ts` interface drift):* Adding a 16th interface or removing one fails the exact count `15`.
  - *Mutant 1C (eager token in comment):* Even a comment mentioning `cc0-acoustic` or `soundfont` in `web/src/main.ts` must fail the regex check.
- **SEiT Verification Oracle:**
  ```bash
  ! rg -n "from ['\"].*playback/" web/src/editor/ && \
  test "$(rg -c '^\s*export\s+interface\s+' web/src/editor/domain/ports.ts)" -eq 15 && \
  ! rg -in "soundfont|cc0Acoustic|cc0-acoustic" web/src/main.ts && \
  rg -n "pbSoundEngine:\s*playback" web/src/main.ts
  ```

### AC-2 (US-1): Gesture Unlock, Subscription & Disposal
- **Input Fixture:** Mock `pbCtrl` (spying on `unlock()`), mock `pbSoundEngine` (spying on `getSoundEngineStatus()`, `getLocalSoundFont()`, `onSoundEngineStatus()`, `setSoundEngine()`, `loadLocalSoundFont()`, and returned `unsubscribe` fn), and both full and legacy (no `syncSoundEngineStatus`) `TimbrePanelHandle` mocks.
- **Expected Output:**
  - Clicking mode switch or triggering local `.sf2` load calls `pbCtrl.unlock()` **synchronously before** calling `pbSoundEngine.setSoundEngine` / `loadLocalSoundFont`.
  - `mountTimbre(view)` syncs initial `getSoundEngineStatus()` and `getLocalSoundFont()`, clears any prior subscription, and registers `onSoundEngineStatus`.
  - Legacy `TimbrePanelHandle` omitting optional `syncSoundEngineStatus?` compiles and passes unchanged.
  - `dispose()` invokes the stored `pbSoundEngine` unsubscribe callback exactly once (and clears it so double-`dispose()` is idempotent).
- **Boundary / Mutant-Killing Cases:**
  - *Mutant 2A (async unlock after await):* Calling `unlock()` after an `await` loses the browser user-gesture window; assert call order index `unlock < setSoundEngine` and `unlock < loadLocalSoundFont`.
  - *Mutant 2B (subscription leak on remount):* Calling `mountTimbre` twice must unsubscribe the first listener before/when registering the second.
  - *Mutant 2C (double-dispose throw):* Calling `dispose()` twice must call `unsub` exactly once.
  - *Mutant 2D (breaking optional handle):* Making `syncSoundEngineStatus` required breaks existing mock handles in `lazyStudioPanels.test.ts`.
- **SEiT Verification Oracle:**
  ```bash
  npm --prefix web run typecheck && npm --prefix web run test -- src/editor/adapters/__tests__/lazyStudioPanels.test.ts
  ```

### AC-3 (US-2): 4-Engine Switcher & Live Status Hooks
- **Input Fixture:** `FIX-DOM-HOOKS`, `FIX-ENGINE-IDS`, and status snapshots covering `idle/active`, `loading` (with byte/`%` progress), and `fallback` (with `fallbackReason`).
- **Expected Output:**
  - All `6` required `data-testid` hooks plus `sound-engine-group`, `soundfont-dropzone`, `soundfont-local-pick-btn`, `soundfont-local-clear-btn`, and `soundfont-local-meta` render when sound engine callbacks are supplied.
  - Mode buttons are native `<button type="button">` elements (never `div[role="button"]`) with accurate `aria-pressed`, `data-active`, and `data-loading` states.
  - `soundbank-status` has `role="status"`, `aria-live="polite"`, `data-engine`, `data-phase`, `data-fallback-reason`, `data-saved-engine`, and renders human-readable active engine name, streaming progress, and fallback reason.
- **Boundary / Mutant-Killing Cases:**
  - *Mutant 3A (stale active button):* While switching from `fast-offline` to `cc0-acoustic` (`phase: "loading"`), `data-loading="true"` appears on the target button and updates to `aria-pressed="true"` / `data-active="true"` only on activation.
  - *Mutant 3B (div button breaking keyboard):* Any mode control with tag name !== `BUTTON` must fail.
  - *Mutant 3C (missing live region):* Omitting `role="status"` or `aria-live="polite"` fails accessibility contract.
  - *Mutant 3D (fallback reason swallowed):* A `fallback` status with `fallbackReason` must populate `data-fallback-reason` and readable status text.
- **SEiT Verification Oracle:**
  ```bash
  npm --prefix web run test -- src/editor/timbre.test.ts && ./scripts/goal-pluggable-soundbanks-oracle.sh
  ```

### AC-4 (US-2): Safe `localStorage` Preference & Zero Cold-Boot I/O
- **Input Fixture:** `FIX-STORAGE` (valid `"cc0-acoustic"`, invalid `"bogus-engine"`, throwing storage mock) and failed/`force-synth-locked` switch responses.
- **Expected Output:**
  - `localStorage` key `jiwa.soundEngine.v1` is read/written **only** inside `timbrePanelView.ts`, wrapped in `try/catch`.
  - Zero occurrences of `localStorage` in `web/src/editor/domain/*.ts`.
  - Engine ID is written **only** when explicit user switch or local upload returns `ok === true`.
  - Failed or `force-synth-locked` attempts leave the prior `jiwa.soundEngine.v1` value untouched.
  - Cold boot and opening Playback Timbre with pre-seeded `jiwa.soundEngine.v1 = "cc0-acoustic"` populate `data-saved-engine="cc0-acoustic"` with **0** remote soundbank fetches and **0** `setSoundEngine` calls.
- **Boundary / Mutant-Killing Cases:**
  - *Mutant 4A (eager auto-restore fetch):* Calling `setSoundEngine(savedEngine)` on mount violates zero-fetch cold boot.
  - *Mutant 4B (persist before confirm):* Writing `localStorage` before awaiting `setSoundEngine` corrupts preference when the switch fails or hits `?audio=synth`.
  - *Mutant 4C (private-browsing crash):* Throwing `SecurityError` from `getItem`/`setItem` must never throw out of mount or click handlers.
  - *Mutant 4D (domain storage leak):* Any `localStorage` reference under `web/src/editor/domain/*.ts` fails.
- **SEiT Verification Oracle:**
  ```bash
  ! rg -n "localStorage" web/src/editor/domain/ && npm --prefix web run test -- src/editor/timbre.test.ts
  ```

### AC-5 (US-3): Local `.sf2`/`.sf3` Dropzone, Validation & Clear
- **Input Fixture:** `FIX-SF2-VALID`, `FIX-SF3-VALID`, `FIX-SF-CORRUPT`, `FIX-SF-EMPTY`, `FIX-SF-OVERSIZE`, `FIX-SF-BOUNDARY-MAX`, `FIX-SF-BAD-EXT`, `FIX-SF-LONG-NAME`.
- **Expected Output:**
  - Valid `.sf2`/`.sf3` (case-insensitive) within `1 B .. 128 MiB` calls `loadLocalSoundFont` and displays filename, format (`SF2`/`SF3`), preset count, and size in `soundfont-local-meta`.
  - Invalid extension, `size <= 0`, or `size > 128 MiB` rejects pre-read (zero `loadLocalSoundFont` calls) and displays an error notice in `soundbank-status`.
  - `fileInput.value` is reset to `""` in `finally` so re-selecting the exact same filename after clearing fires `change`.
  - `soundfont-local-clear-btn` is hidden when no local bank exists and visible when loaded; clicking it invokes `clearLocalSoundFont`.
  - Rapid concurrent actions (mode click while file read is pending, or second drop before first finishes) are fenced by monotonic `requestGen` so stale async continuations do not overwrite newer UI state or `localStorage`.
  - Drag events (`dragenter`, `dragover`, `dragleave`, `drop`) call `preventDefault()`, toggle `.is-dragover`, and clear `.is-dragover` on leave/drop.
  - Corrupt file or `?audio=synth` lock surfaces clear error in `soundbank-status` without breaking active audio.
- **Boundary / Mutant-Killing Cases:**
  - *Mutant 5A (off-by-one 128 MiB):* `134_217_728` B passes guard; `134_217_729` B is rejected.
  - *Mutant 5B (missing input reset):* Re-picking `test-choir.sf2` after clear fails silently if `fileInput.value = ""` is omitted.
  - *Mutant 5C (stale promise race):* Resolving an earlier `cc0-acoustic` or `file.arrayBuffer()` promise after a newer `fast-offline` click must be ignored.
  - *Mutant 5D (clear button always visible):* Showing `soundfont-local-clear-btn` with no loaded bank violates visibility contract.
- **SEiT Verification Oracle:**
  ```bash
  npm --prefix web run test -- src/editor/timbre.test.ts
  ```

### AC-6 (US-4): Backward Compatibility, Read-Only & Keyboard Parity
- **Input Fixture:** Panel mounted (a) with quality callbacks only, (b) with neither quality nor sound-engine callbacks, (c) with both, and (d) with `readOnlyHashLock: true` (`#s=` rehearsal link).
- **Expected Output:**
  - `[data-testid="playback-quality-select"]` renders whenever `getQualityMode` + `onSelectQualityMode` are passed, and is omitted when absent.
  - Switching engine to `studio-samples` syncs `playback-quality-select` to `"studio-samples"`; switching to `fast-offline`, `cc0-acoustic`, or `soundfont` syncs it to `"fast-offline"`.
  - Existing `natural-playback.spec.ts`, `timbre.test.ts`, and `editorShell.test.ts` pass unchanged.
  - Under `readOnlyHashLock: true`, score timbre sliders remain disabled while all 4 engine buttons, dropzone, file input, pick/clear buttons, and `playback-quality-select` remain enabled.
  - Native `<button>` controls preserve Space-to-play, Enter-to-activate, and Escape-to-close-drawer.
- **Boundary / Mutant-Killing Cases:**
  - *Mutant 6A (global readonly disable):* Disabling the entire drawer on `#s=` links breaks rehearsal sound engine switching.
  - *Mutant 6B (quality select drift):* Switching to `cc0-acoustic` while leaving `playback-quality-select` on `"studio-samples"` breaks sync invariant.
- **SEiT Verification Oracle:**
  ```bash
  npm --prefix web run test -- src/editor/timbre.test.ts src/editor/editorShell.test.ts && \
  (cd web && npx playwright test e2e/natural-playback.spec.ts)
  ```

### AC-7 (US-4): Responsive Drawer CSS & Zero Overflow
- **Input Fixture:** `FIX-VIEWPORTS` (`1440x900` floating `300px` drawer + docked Arrange inspector; `390x844` mobile drawer) with `FIX-SF-LONG-NAME` loaded and a long fallback status message.
- **Expected Output:**
  - `.jiwa-sound-engine-grid` renders as a 2x2 grid (`repeat(2, minmax(0, 1fr))`) with button truncation (`text-overflow: ellipsis`, `white-space: nowrap`, `min-width: 0`).
  - `.jiwa-soundbank-status` wraps long strings (`overflow-wrap: anywhere`, `min-width: 0`) without overflowing the `300px` drawer.
  - `.jiwa-soundfont-meta` truncates `FIX-SF-LONG-NAME` with ellipsis.
  - Both desktop and mobile maintain `scrollWidth <= innerWidth + 1` and header height `<= 44px`.
  - Mobile (`<= 767px`) applies `min-height: var(--touch-target-min)` to `.jiwa-sound-engine-btn`.
- **Boundary / Mutant-Killing Cases:**
  - *Mutant 7A (missing `minmax(0, 1fr)` / `min-width: 0`):* Long engine label or filename blows out the `300px` drawer horizontally on `390x844`.
- **SEiT Verification Oracle:**
  ```bash
  (cd web && npx playwright test e2e/pluggable-sound-engines.spec.ts) && ./scripts/goal-verify.sh
  ```

### AC-8 (US-5): Comprehensive Vitest Coverage
- **Input Fixture:** `web/src/editor/timbre.test.ts` and `web/src/editor/adapters/__tests__/lazyStudioPanels.test.ts`.
- **Expected Output:** Tests cover all `6` required testids, 4-engine switching, progress/fallback rendering, `.sf2`/`.sf3` pick/drop/validation/clear flows, `?audio=synth` lock feedback, `localStorage` persistence (including zero-fetch mount and throwing storage), read-only `#s=` parity, `pbCtrl.unlock()` call ordering, and `pbSoundEngine` subscription cleanup on `dispose()`.
- **Boundary / Mutant-Killing Cases:** Every mutant in AC-2 through AC-6 fails at least one Vitest assertion.
- **SEiT Verification Oracle:**
  ```bash
  npm --prefix web run test
  ```

### AC-9 (US-6): Playwright E2E 4-Engine Switching & Zero-Fetch Boot
- **Input Fixture:** `web/e2e/pluggable-sound-engines.spec.ts` with `attachOfflineGuard(page)`, followed by LIFO `page.route("**/jiwa-soundbanks/**", ...)` fulfilling `FIX-CC0-MANIFEST` and `FIX-WAV-44`.
- **Expected Output:**
  - Clicks real `Abide With Me (Demo)` button; asserts `.jiwa-page svg g.note` count `>= 20` with positive bounding boxes (per `AGENTS.md`).
  - Records **0** requests to `**/jiwa-soundbanks/**` on cold boot and after opening Playback Timbre.
  - During active playback, switches `fast-offline` -> `studio-samples` -> `cc0-acoustic` -> `soundfont` -> `fast-offline`, verifying `aria-pressed`, `data-active`, `soundbank-status`, and `playback-quality-select` sync with zero `console.error` / `pageerror`.
- **Boundary / Mutant-Killing Cases:**
  - *Mutant 9A (fake container check):* Asserting only container visibility instead of `>= 20` SVG `g.note` elements with positive bounding boxes fails `AGENTS.md` rule 3.
  - *Mutant 9B (prefetch on drawer open):* Any `jiwa-soundbanks` request before clicking `cc0-acoustic` or `soundfont` fails the zero-fetch assertion.
  - *Mutant 9C (route ordering bug):* Registering `page.route` **before** `attachOfflineGuard` causes the offline guard to abort the mock route.
- **SEiT Verification Oracle:**
  ```bash
  (cd web && npx playwright test e2e/pluggable-sound-engines.spec.ts)
  ```

### AC-10 (US-6): Playwright E2E Fallback, Local SF2 Drop, Synth Lock & Rehearsal Link
- **Input Fixture:** `FIX-ERROR-COLLECTOR`, HTTP `503` route for `**/jiwa-soundbanks/**`, `FIX-SF2-VALID`, `FIX-SF-CORRUPT`, `FIX-URL` (`/?audio=synth`, `/#s=<valid>`), and pre-seeded `FIX-STORAGE`.
- **Expected Output:**
  - Simulated HTTP `503` / offline `jiwa-soundbanks` failure degrades gracefully to `fast-offline` with explicit fallback reason in `soundbank-status`, uninterrupted playback, zero `pageerror`, and zero unexpected `console.error` (only Chromium's `Failed to load resource` for the mocked `503` URL filtered).
  - Uploading `FIX-SF2-VALID` via `setInputFiles` shows filename, `SF2`, preset count, and size; uploading `FIX-SF-CORRUPT` rejects without breaking audio; clicking `soundfont-local-clear-btn` clears metadata and hides the clear button.
  - `/?audio=synth` lock keeps `fast-offline` active, shows `force-synth-locked` feedback on attempted switch/upload, leaves `localStorage` unchanged, and makes `0` soundbank fetches.
  - Read-only `#s=` link keeps sound engine controls enabled while score timbre sliders remain disabled.
  - Pre-seeded `jiwa.soundEngine.v1` loads into `data-saved-engine` with `0` cold-boot remote fetches.
  - `git status` confirms zero files created under `web/public/audio/**`.
- **Boundary / Mutant-Killing Cases:**
  - *Mutant 10A (over-broad error swallow):* Filtering all `console.error` messages hides real application bugs; only the mocked `jiwa-soundbanks` `Failed to load resource` line may be excluded.
  - *Mutant 10B (committed binary leak):* Adding a `.sf2` fixture under `web/public/audio/**` fails path guardrail.
- **SEiT Verification Oracle:**
  ```bash
  (cd web && npx playwright test e2e/pluggable-sound-engines.spec.ts) && \
  test -z "$(git status --porcelain web/public/audio/)"
  ```

### AC-11 (US-6): Build, Bundle Budget & Regression Gates
- **Input Fixture:** Full repo build & test suite after Phases 1 and 2.
- **Expected Output:**
  - Go core tests pass with `-race`.
  - TypeScript typecheck passes with zero errors.
  - Vitest passes with zero failures.
  - Vite production build produces `>= 4` JS chunks, isolated `timbre-*.js`, and `web/dist/assets/index-*.js` with raw size `<= 163_840 B` (`160 KB`) and gzipped size `<= 61_440 B` (`60 KB`).
  - `natural-playback.spec.ts` passes with zero regressions.
- **Boundary / Mutant-Killing Cases:**
  - *Mutant 11A (chunk collapse):* Accidentally importing `timbrePanelView.ts` statically from `main.ts` or `editorShell.ts` merges `timbre` into `index-*.js` and breaks lazy chunk isolation.
- **SEiT Verification Oracle:**
  ```bash
  go test -race -count=1 ./pkg/core/... && \
  npm --prefix web run typecheck && \
  npm --prefix web run test && \
  npm --prefix web run build && \
  (cd web && npx playwright test e2e/natural-playback.spec.ts)
  ```

### AC-12 (US-6): Final Goal Oracle `100.00%`, Live Verify & Path Guardrails
- **Input Fixture:** Completed branch diff relative to base commit.
- **Expected Output:**
  - `./scripts/goal-pluggable-soundbanks-oracle.sh` exits `0`, prints `[PASS]` for all `8/8` checks, and outputs `BIZWF_ORACLE_METRIC=100.00`.
  - `./scripts/goal-verify.sh` exits `0` on desktop and mobile.
  - Zero edits to forbidden Charter paths: `pkg/core/**`, `web/public/audio/**`, `web/src/editor/domain/ports.ts`, `web/src/playback/**`, `docs/ontology.cue`, `scripts/goal-*.sh`, `.bizwf/goals/**`, `.github/workflows/**`, `Makefile`, `go.mod`, `go.sum`.
- **SEiT Verification Oracle:**
  ```bash
  ./scripts/goal-pluggable-soundbanks-oracle.sh && \
  ./scripts/goal-verify.sh && \
  ! git diff --name-only | rg '^(pkg/core/|web/public/audio/|web/src/editor/domain/ports\.ts$|web/src/playback/|docs/ontology\.cue$|scripts/goal-.*\.sh$|\.bizwf/goals/|\.github/workflows/|Makefile$|go\.mod$|go\.sum$)'
  ```

---

## 3. Mutant-Killing Summary

| Behavioral Mutant | Killing AC | Primary Assertion |
| :--- | :---: | :--- |
| Cross-domain import from `web/src/playback/**` into `web/src/editor/**` | AC-1 | Static `rg` import check + ontology |
| Eager `soundfont`/`cc0-acoustic` token in `web/src/main.ts` | AC-1, AC-12 | Oracle check #2 + case-insensitive `rg` |
| `ports.ts` modified away from `15` exported interfaces | AC-1, AC-12 | Exact count `15` |
| Missing synchronous `pbCtrl.unlock()` before engine switch/drop | AC-2 | Call-order spy `unlock < setSoundEngine` / `loadLocalSoundFont` |
| Leaked `pbSoundEngine` status listener on remount or `dispose()` | AC-2 | `unsubscribe` call count assertions |
| Non-button clickable element (`div[role="button"]`) | AC-3, AC-6 | Tag name `BUTTON` + keyboard Space/Enter/Escape |
| Auto-fetching saved `localStorage` engine on cold boot | AC-4, AC-9 | Zero `jiwa-soundbanks` requests on boot and drawer open |
| Writing `jiwa.soundEngine.v1` on failed / `?audio=synth` switch | AC-4, AC-10 | `localStorage` value unchanged after failure |
| Off-by-one file size guard (`128 MiB`) or missing `fileInput.value = ""` | AC-5 | Boundary size test + re-select same filename test |
| Stale async continuation overwriting newer user selection | AC-5 | Out-of-order deferred promise resolution test |
| Disabling sound engine controls on `#s=` read-only rehearsal link | AC-6, AC-10 | Enabled assertions alongside disabled timbre sliders |
| Horizontal overflow on `390x844` or `300px` drawer with long filename | AC-7 | `scrollWidth <= innerWidth + 1` + ellipsis truncation |
| Over-broad `console.error` suppression in HTTP `503` E2E test | AC-10 | Exact URL-scoped `Failed to load resource` filter |

---

## 4. SEiT Execution Sequence

1. Run static boundary & forbidden-path checks (`AC-1`, `AC-4` storage check, `AC-12` diff check).
2. Run Go core, TypeScript typecheck, Vitest, and Vite build (`AC-2`..`AC-8`, `AC-11`).
3. Run Playwright E2E regression (`natural-playback.spec.ts`) and new suite (`pluggable-sound-engines.spec.ts`) (`AC-6`, `AC-7`, `AC-9`, `AC-10`, `AC-11`).
4. Run `./scripts/goal-pluggable-soundbanks-oracle.sh` (assert `8/8`, `BIZWF_ORACLE_METRIC=100.00`) and `./scripts/goal-verify.sh` (`AC-12`).
5. Record all pass/fail evidence inside `07-working-tool.md`.
