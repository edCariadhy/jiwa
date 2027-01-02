# 02b. Epic PRD — `sound-engine-ui-switcher-dropzone-and-e2e`

> **Epic:** `sound-engine-ui-switcher-dropzone-and-e2e` (`jiwa` — Goal `pluggable-acoustic-soundbanks-and-dynamic-loudness`, Vertical Epic 5 of 5 — Final)
> **Upstream Gate:** `01-destination-document.md` (`approved_by: goal-charter:pluggable-acoustic-soundbanks-and-dynamic-loudness`, human-approved goal charter)
> **Classification:** `dev_needed: true` | `fe_needed: true` | `state_diagram_needed: true`
> **Planned Bounded Domain:** `sound-engine-ui-and-e2e` (single cohesive UI, wiring, and Playwright E2E domain across 2 ordered internal phases)
> **Research Council Roster:** Product Manager, Software Architect, Frontend UI & Accessibility Architect, Editor-Playback Boundary Architect, Playwright E2E & Bundle Auditor

---

## In Three Sentences

Today `jiwa` ships all four playback engines internally, but musicians only see a two-option quality dropdown with no way to pick CC0 Acoustic, drop a SoundFont file, or view loading status. This final epic adds the four-engine switcher, local `.sf2`/`.sf3` dropzone, and live status banner inside the lazy Playback Timbre drawer plus full Chromium E2E tests. Users keep instant zero-fetch offline startup and full backward compatibility while lifting the soundbanks oracle from `75.00%` (`6/8`) to `100.00%` (`8/8`).

## At-a-Glance Snapshot

| Dimension | Decision |
| :--- | :--- |
| **Goal Progress** | Advance soundbanks oracle from `6/8` (`75.00%`) to `8/8` (`100.00%`) |
| **UI Surface** | 2x2 engine switcher, `.sf2`/`.sf3` dropzone, and live status in lazy Timbre drawer |
| **Boundary Safety** | Structural `EditorSoundEnginePort`; zero `web_playback` imports; `ports.ts` stays at `15` |
| **Cold-Boot Budget** | Zero eager `soundfont`/`cc0` tokens in `main.ts`; `index-*.js <= 160 KB` raw, `<= 60 KB` gz |
| **Browser Verification** | Offline Playwright E2E covering 4 engines, 503 fallback, local SF2 drop, and synth lock |
| **Out of Scope** | Changes to `web/src/playback/**`, `pkg/core/**`, `web/public/audio/**`, or frozen scripts |

---

## 1. Problem Framing, Worked Flow & Product Vision

### Problem Statement

Vertical Epics 1 through 4 delivered musical dynamic gain, the lazy sound engine registry, the CC0 acoustic adapter, and the SF2/SF3 SoundFont adapter, lifting the goal oracle to `6/8` (`75.00%`). Only two user-facing gaps remain before the goal is complete:

1. **No four-engine switcher, local dropzone, or live status UI:** The lazy Playback Timbre drawer (`web/src/editor/adapters/timbrePanelView.ts`) currently exposes only the legacy two-option quality dropdown (`playback-quality-select`). Musicians cannot pick `cc0-acoustic` or `soundfont`, upload a personal `.sf2`/`.sf3` file, clear a loaded file, or read progress and fallback diagnostics.
2. **Unwired sound-engine control port in the editor shell:** The live playback runtime already returns `SoundEngineControlPort`, yet `web/src/main.ts`, `EditorShell`, and `LazyStudioPanels` only pass `pbQuality`. They do not forward `pbSoundEngine`, unlock audio on mode switch gestures, or clean up status subscriptions on disposal.
3. **No end-to-end Chromium verification for pluggable sound engines:** `web/e2e/pluggable-sound-engines.spec.ts` does not exist yet, leaving real browser switching, offline/HTTP `503` fallback, local `.sf2` ingestion, `?audio=synth` lock enforcement, and desktop/mobile drawer layout unverified end to end.

### Concrete Worked Example (Switching Engines and Dropping a Choir SoundFont)

1. **Instant zero-fetch startup:** Choirmaster "Raka" opens `jiwa` and clicks `Abide With Me (Demo)`. The score engraves over `20` visible notes while making `0` remote soundbank requests and loading `0` soundbank chunks.
2. **Open the Timbre drawer without network I/O:** Raka opens Playback Timbre. All four sound engine buttons, the local SoundFont dropzone, the status banner, and the legacy quality selector appear cleanly inside the `300px` drawer with `0` network fetches.
3. **Switch smoothly across engines during playback:** Raka presses Play and clicks `Studio Samples`, then `CC0 Acoustic`. The click unlocks Web Audio immediately, streams download progress into `soundbank-status`, activates the acoustic engine while playback keeps running, and saves the chosen engine preference in browser storage.
4. **Recover cleanly when the network drops:** On a rehearsal train with no signal, an unreachable soundbank returns HTTP `503`. The status banner explains the fallback clearly while `jiwa` switches seamlessly back to `Fast Offline` with uninterrupted playback and zero uncaught page errors.
5. **Drop and clear a personal SoundFont:** Raka drops `test-choir.sf2` onto the dropzone. `jiwa` validates and stores it privately in the browser, displays filename, format, preset count, and size, plays back immediately, rejects a corrupt file without breaking audio, and clears the local bank cleanly on demand.

### Target Personas

| Persona | Context | Core Need | Value Delivered |
| :--- | :--- | :--- | :--- |
| **Choirmaster ("Raka")** | Rehearsing on desktop and phone | Switch acoustic banks or drop custom SF2 without breakage | 4-mode grid, private local dropzone, clear fallback notices |
| **Singer ("Sinta")** | Opening read-only `#s=` links | Choose better playback sound without editing the score | Engine switcher and dropzone stay enabled on read-only links |
| **Maintainer ("Dian")** | Guarding bundle and architecture | Zero coupling, zero regressions, deterministic E2E proof | Structural port, lazy `timbre` chunk, `8/8` oracle pass |

### North-Star Measurable Exit Criteria

1. **Complete Sound Engine UI (`timbrePanelView.ts`, `editor.css`):** Render all `6` required `data-testid` hooks plus clear-bank control while preserving `playback-quality-select`, read-only `#s=` parity, keyboard accessibility, and zero horizontal overflow on desktop (`1440x900`) and mobile (`390x844`).
2. **Clean Structural Boundary (`main.ts`, `editorShell.ts`, `lazyStudioPanels.ts`):** Wire `pbSoundEngine` structurally with zero imports from `web/src/playback/**`, zero edits to `web/src/editor/domain/ports.ts` (`15` interfaces), zero eager `soundfont`/`cc0` tokens in `web/src/main.ts`, and complete subscription disposal.
3. **Deterministic Unit & E2E Proof (`timbre.test.ts`, `lazyStudioPanels.test.ts`, `pluggable-sound-engines.spec.ts`):** Pass all Vitest and Playwright suites covering 4-engine switching, intercepted CC0 loading, offline/HTTP `503` fallback, in-memory `.sf2` drop and clear, `?audio=synth` lock, and zero console/page errors.
4. **Full Goal Oracle & Live Verification (`100.00%`):** Pass Go core tests, TypeScript typecheck, Vitest, Vite build (`index-*.js <= 160 KB` raw and `<= 60 KB` gz, `>= 4` chunks), `./scripts/goal-pluggable-soundbanks-oracle.sh` (`8/8`, `100.00%`), and `./scripts/goal-verify.sh`.

---

## 2. Research Council Decisions (Empirically Audited Against Live Codebase)

The Research Council audited `timbrePanelView.ts`, `lazyStudioPanels.ts`, `editorShell.ts`, `main.ts`, `editor.css`, `domFocusAdapter.ts`, `webAudioPlayer.ts`, `cc0AcousticEngine.ts`, `soundfontEngine.ts`, `vite.config.ts`, `ontology.cue`, `natural-playback.spec.ts`, and `goal-pluggable-soundbanks-oracle.sh`. Seven binding decisions resolve every architectural, UX, and testing trap before Stage 4 design.

### Decision 1: Structural `EditorSoundEnginePort`, `15`-Interface Cap & Zero-Token `main.ts`

`docs/ontology.cue` restricts `web_editor` imports exclusively to `web_contracts`, and the frozen oracle enforces exactly `15` exported interfaces in `web/src/editor/domain/ports.ts` plus zero matches for `soundfont`, `cc0Acoustic`, or `cc0-acoustic` in `web/src/main.ts`.

- **Structural editor-local port:** Define `EditorSoundEnginePort` and its structural companion value types (`EditorSoundEngineId`, `EditorSoundEnginePhase`, `EditorSoundEngineFallbackReason`, `EditorSoundbankProgress`, `EditorSoundEngineStatus`, `EditorLocalSoundFontMetadata`, `EditorSoundEngineActivationResult`, `EditorLoadLocalSoundFontResult`, `EditorClearLocalSoundFontResult`) in `web/src/editor/adapters/lazyStudioPanels.ts` (mirrored/imported type-only by `timbrePanelView.ts`).
- **Exact structural assignability:** Mirror the exact method names, readonly modifiers, and union literals of `SoundEngineControlPort` in `web/src/playback/ports.ts` so `WebAudioPlayer` satisfies `EditorSoundEnginePort` structurally without any import across domains.
- **Minimal composition wiring:** Add `readonly pbSoundEngine?: EditorSoundEnginePort` to `EditorShellDeps` and `LazyStudioPanelsDeps`, and pass `pbSoundEngine: playback` in `web/src/main.ts`. Leave `web/src/editor/domain/ports.ts` untouched (`15` interfaces) and keep `web/src/main.ts` free of any forbidden engine tokens (even in comments).

### Decision 2: Gesture-Time `AudioContext` Unlock & Lifecycle Subscription Cleanup

Auditing `Cc0AcousticEngine.activate()` uncovered a concrete runtime trap: when a score plan is loaded and zones need decoding, `Cc0AcousticEngine` checks `audioSession.getAudioContext()` and fails with `activation-failed` if `AudioContext` has not been unlocked yet.

- **Synchronous unlock inside user gestures:** In `LazyStudioPanels`'s `timbrePanel` loader callbacks (`onSelectSoundEngine` and `onLoadLocalSoundFont`), invoke `this.deps.pbCtrl.unlock()` synchronously before calling `pbSoundEngine.setSoundEngine(id)` or `pbSoundEngine.loadLocalSoundFont(...)`. Because button clicks and file selections are user gestures, Web Audio creates and resumes the context synchronously with zero edits to `web/src/playback/**`.
- **Backward-compatible `TimbrePanelHandle`:** Keep `syncSoundEngineStatus?(status, localMeta)` **optional** on `TimbrePanelHandle` so existing mock handles in `lazyStudioPanels.test.ts` continue compiling and passing unmodified.
- **Clean subscription lifecycle:** In `LazyStudioPanels.mountTimbre(view)`, immediately sync `pbSoundEngine.getSoundEngineStatus()` and `pbSoundEngine.getLocalSoundFont()`, clear any prior subscription, and store `pbSoundEngineUnsub = pbSoundEngine.onSoundEngineStatus(...)`. In `LazyStudioPanels.dispose()`, invoke and clear `pbSoundEngineUnsub` alongside `pbQualityUnsub`.

### Decision 3: `TimbrePanelView` DOM, ARIA Semantics & `playback-quality-select` Coexistence

Existing Playwright and Vitest suites (`natural-playback.spec.ts`, `timbre.test.ts`, `editorShell.test.ts`) rely on `[data-testid="playback-quality-select"]` and on omitting quality controls when callbacks are absent.

- **Coexistence rules:** Keep `[data-testid="playback-quality-select"]` mounted whenever `getQualityMode` and `onSelectQualityMode` are supplied. Mount the Sound Engine section whenever sound engine callbacks are supplied. Both controls stay synchronized: switching to `studio-samples` updates `playback-quality-select` to `studio-samples`, while `fast-offline`, `cc0-acoustic`, and `soundfont` map `playback-quality-select` to `fast-offline` per `WebAudioPlayer`.
- **Canonical DOM and ARIA hooks:**

| Control | `data-testid` | ARIA & State Contract |
| :--- | :--- | :--- |
| **Mode group** | `sound-engine-group` | `role="group"`, `aria-label="Sound Engine"`, 2x2 button grid |
| **4 Mode buttons** | `sound-engine-mode-{fast-offline, studio-samples, cc0-acoustic, soundfont}` | `<button type="button">`, `aria-pressed`, `data-active`, `data-loading` |
| **File input** | `soundfont-local-file-input` | `<input type="file" accept=".sf2,.sf3">`, accessible label |
| **Dropzone & actions** | `soundfont-dropzone`, `soundfont-local-pick-btn`, `soundfont-local-clear-btn` | Native `<button>` controls; clear button hidden when no bank |
| **Local metadata** | `soundfont-local-meta` | Truncated filename, format (`SF2`/`SF3`), preset count, size |
| **Live status** | `soundbank-status` | `role="status"`, `aria-live="polite"`, `data-engine`, `data-phase`, `data-fallback-reason`, `data-saved-engine` |

- **Keyboard and read-only parity:** Use real `<button>` elements (never `div[role="button"]`) so `NativeControlKeyGuard` preserves Space-to-play, Enter-to-activate, and Escape-to-close-drawer. On read-only `#s=` rehearsal links (`readOnlyHashLock`), keep all sound engine buttons, dropzone, clear button, and `playback-quality-select` enabled while score timbre sliders remain disabled.

### Decision 4: Status Formatting, `?audio=synth` Lock & Zero-Fetch `localStorage` Persistence

Status formatting, `?audio=synth` feedback, and preference persistence must stay deterministic, race-free, and strictly zero-fetch on cold boot.

- **Pure status view model:** Extract a zero-DOM `SoundEngineStatusViewModel` inside `timbrePanelView.ts` mapping `(status, localMeta, savedEngine, localNotice)` to human-readable status text and structured `data-*` attributes. Display active engine name, percentage or byte progress while `loading`, clear fallback reasons on `fallback`, and local bank details when loaded.
- **Interactive `?audio=synth` lock feedback:** Keep mode buttons and the file input clickable rather than preemptively disabled, because `SoundEngineStatus` only surfaces `fallbackReason: "force-synth-locked"` when a switch or upload is attempted. When `setSoundEngine` or `loadLocalSoundFont` rejects with `force-synth-locked`, keep `sound-engine-mode-fast-offline` active (`aria-pressed="true"`), report the lock clearly in `soundbank-status`, and never overwrite `localStorage`.
- **Safe `localStorage` preference persistence (`jiwa.soundEngine.v1`):** Read and write `jiwa.soundEngine.v1` inside `timbrePanelView.ts` (never in `web/src/editor/domain/*.ts`, honoring `timbre.test.ts:535`) wrapped in `try/catch` for private-browsing safety. Persist the engine ID **only** after an explicit user switch or local SoundFont upload succeeds (`ok === true`). On drawer mount, read the saved ID solely into `data-saved-engine` and an optional hint (`Saved preference: ...`) — **never** trigger automatic remote soundbank fetches on cold boot or drawer open.

### Decision 5: Local `.sf2`/`.sf3` Dropzone Edge Cases & Generation Fencing

Async file reading (`file.arrayBuffer()`) and rapid clicks can race if left unfenced.

- **Pre-read validation and input reset:** On `<input type="file">` `change` or dropzone `drop`, immediately reset `fileInput.value = ""` inside `finally` so re-selecting the same filename after clearing always fires `change`. Before reading bytes, reject missing files, unsupported extensions (must match `/\.(sf2|sf3)$/i`), empty files (`size <= 0`), and oversized files (`> 128 MiB`) with a clear notice in `soundbank-status`.
- **Monotonic request fencing:** Maintain a monotonic `requestGen` counter inside `TimbrePanelView` incremented on every mode button click, file drop/pick, and clear action. Discard stale async continuations from `file.arrayBuffer()`, `setSoundEngine()`, `loadLocalSoundFont()`, or `clearLocalSoundFont()` whenever `gen !== this.requestGen`.
- **Drag-and-drop hygiene:** Handle `dragenter`, `dragover`, `dragleave`, and `drop` on `soundfont-dropzone` with `preventDefault()`, toggling `.is-dragover` cleanly and clearing it on drop/leave.

### Decision 6: Compact Drawer CSS & Entry Bundle Isolation

Current build measurements show `web/dist/assets/index-*.js` at `102,209 B` (`99.81 KB`) raw and `28,144 B` (`27.48 KB`) gzipped across `13` chunks, with `timbre-*.js` isolated at `10.51 KB` raw.

- **Lazy chunk discipline:** Keep all new DOM builders, `SoundEngineStatusViewModel`, `localStorage` persistence, and drag-and-drop handlers strictly inside `web/src/editor/adapters/timbrePanelView.ts` (routed to the lazy `"timbre"` chunk by `TIMBRE_RE` in `web/vite.config.ts`). Keep `main.ts`, `editorShell.ts`, and `lazyStudioPanels.ts` deltas minimal (`< 1 KB` raw impact on `index-*.js`), keeping total entry size far below the `160 KB` raw / `60 KB` gz ceiling.
- **Overflow-free `300px` and mobile CSS (`web/src/styles/editor.css`):** Lay out `.jiwa-sound-engine-grid` as a 2x2 grid (`grid-template-columns: repeat(2, minmax(0, 1fr))`, `gap: 6px`) with button truncation (`min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; min-height: 32px`), styled using existing tokens (`--accent-primary`, `--border-subtle`, `--bg-canvas`, `--text-muted`). Apply `min-width: 0` and `overflow-wrap: anywhere` on `.jiwa-soundbank-status` and ellipsis truncation on `.jiwa-soundfont-meta`. Under `@media (max-width: 767px)`, bump `.jiwa-sound-engine-btn` to `min-height: var(--touch-target-min)` so `scrollWidth <= innerWidth + 1` holds on both `1440x900` and `390x844`.

### Decision 7: Deterministic Playwright E2E Matrix & Single Cohesive Bounded Domain

`attachOfflineGuard(page)` aborts non-localhost requests and fails on every `console.error`, while Playwright evaluates routes in LIFO order and Chromium emits a built-in `Failed to load resource` console error whenever a route returns HTTP `503` or aborts.

- **Offline-safe route and fixture discipline (`web/e2e/pluggable-sound-engines.spec.ts`):**
  - Boot real user entry points (`Abide With Me (Demo)` and `#s=` rehearsal links) and assert rendered musical content (`.jiwa-page svg g.note` count `>= 20` with positive bounding boxes).
  - Register `page.route("**/jiwa-soundbanks/**", ...)` **after** `attachOfflineGuard` to fulfill `cc0/manifest.json` (`schemaVersion: "1.0"`, `engineId: "cc0-acoustic"`, `license: "CC0-1.0"`, `family: "choir"`) and a programmatically generated 44-byte RIFF/`WAVE` PCM buffer (`audio/wav`) with zero errors.
  - Build minimal valid RIFF/`sfbk` `.sf2` buffers programmatically in-memory (matching `soundfontParser.test.ts` — zero binary files committed under `web/public/audio/**`) for `setInputFiles` local upload tests.
  - For the simulated HTTP `503` / offline fallback test, use a strict custom error collector that fails on **any** `pageerror` and **any** application `console.error`, filtering solely Chromium's expected `Failed to load resource` message for the intentionally failed `jiwa-soundbanks` URL.
- **Single cohesive bounded domain (`sound-engine-ui-and-e2e`):** Execute Epic 5 as **one cohesive bounded domain** across two ordered internal phases (Phase 1: structural port wiring, `TimbrePanelView` switcher/dropzone, CSS, and Vitest suites; Phase 2: `web/e2e/pluggable-sound-engines.spec.ts` and full `8/8` oracle verification). Keeping UI and E2E in one atomic domain avoids cross-PR merge stalls and delivers a single CI-green PR that lifts the goal oracle cleanly from `75.00%` to `100.00%`.

---

## 3. Business & User Lifecycle (State Model)

Two user-facing lifecycles govern this epic's behavior: **Sound Engine Selection & Playback Status Lifecycle** and **Local SoundFont File Dropzone & Bank Lifecycle**. Internal DOM node trees, Rollup chunk splits, and Playwright route mechanics belong to Stage 4 TRD-I and Stage 5 TRD-II.

![Business & User Lifecycle](./diagrams/02b-state-lifecycle.excalidraw.svg)

*Canonical editable Excalidraw source: [02b-state-lifecycle.excalidraw](./diagrams/02b-state-lifecycle.excalidraw)*

### Key Lifecycle Invariants

1. **Zero-Fetch Startup & Explicit Activation:** Both cold boot and opening Playback Timbre remain in `Fast Offline (Default)` with `0` remote soundbank fetches. Only an explicit user mode click or file upload activates `Studio Samples`, `CC0 Acoustic`, or `SoundFont`, saving the engine preference to browser storage only upon successful activation.
2. **Graceful Degradation Under Network Failure or `?audio=synth` Lock:** Unreachable soundbanks (offline or HTTP `503`) and `?audio=synth` locks transition to `Fallback (Fast Offline)` with an explicit status message while keeping score playback uninterrupted and leaving any previously saved browser preference untouched.
3. **Private Local SoundFont Validation & Clean Revert:** Dropping or picking a `.sf2`/`.sf3` file validates type, size, and binary integrity client-side with zero server uploads. Corrupt or locked drops report a clear notice while preserving the currently playing bank; clearing removes the browser copy and reverts cleanly to hosted SoundFont or `Fast Offline`.

---

## 4. Prioritized User Stories (`US-1` – `US-6`)

| ID | Priority | Phase | User Story |
| :--- | :---: | :---: | :--- |
| **US-1** | **P0** | Phase 1 | Wire `SoundEngineControlPort` structurally from `main.ts` to lazy `TimbrePanelView` |
| **US-2** | **P0** | Phase 1 | Switch among all 4 sound engines with live progress and fallback status |
| **US-3** | **P0** | Phase 1 | Drop, inspect, validate, and clear personal `.sf2`/`.sf3` files privately |
| **US-4** | **P0** | Phase 1 | Preserve `playback-quality-select`, read-only `#s=` links, and responsive CSS |
| **US-5** | **P0** | Phase 1 | Verify UI switcher, dropzone, status, and lazy disposal with Vitest |
| **US-6** | **P0** | Phase 2 | Prove 4 engines, 503 fallback, local SF2 drop, and synth lock via Playwright |

---

## 5. Numbered Falsifiable Acceptance Criteria (`AC-1` – `AC-12`)

Every criterion below is strictly pass or fail and defines the verification contract for `qa-agent` (`03c-test-fixtures.md`) and `seit-agent` (`07-working-tool.md`).

- **AC-1 (US-1 — Structural Port & Architecture Boundary):** `web/src/editor/adapters/lazyStudioPanels.ts` defines a structural `EditorSoundEnginePort` satisfied by `WebAudioPlayer` with zero imports from `web/src/playback/**`; `web/src/editor/domain/ports.ts` remains untouched at exactly `15` exported interfaces; `web/src/main.ts` passes `pbSoundEngine: playback` with zero occurrences of `soundfont`, `cc0Acoustic`, or `cc0-acoustic` (case-insensitive).
- **AC-2 (US-1 — Gesture Unlock, Subscription & Disposal):** `LazyStudioPanels` invokes `pbCtrl.unlock()` synchronously before calling `pbSoundEngine.setSoundEngine` or `loadLocalSoundFont`, syncs initial status and local metadata in `mountTimbre`, keeps `TimbrePanelHandle.syncSoundEngineStatus?` optional, and unsubscribes `pbSoundEngine` cleanly in `dispose()`.
- **AC-3 (US-2 — 4-Engine Switcher & Live Status Hooks):** When sound engine callbacks are wired, `TimbrePanelView` renders all `6` required `data-testid` hooks (`sound-engine-mode-fast-offline`, `sound-engine-mode-studio-samples`, `sound-engine-mode-cc0-acoustic`, `sound-engine-mode-soundfont`, `soundfont-local-file-input`, `soundbank-status`) using accessible `<button>` controls (`aria-pressed`, `data-active`, `data-loading`) and a persistent `role="status"` `aria-live="polite"` banner displaying active engine, streaming progress, and fallback reasons.
- **AC-4 (US-2 — Safe `localStorage` Preference & Zero Cold-Boot I/O):** Successful user engine switches persist the engine ID to `jiwa.soundEngine.v1` inside `timbrePanelView.ts` (wrapped in `try/catch`, zero `localStorage` in `web/src/editor/domain/*.ts`); failed or synth-locked attempts do not overwrite storage; booting the app or opening Playback Timbre performs `0` remote soundbank fetches.
- **AC-5 (US-3 — Local `.sf2`/`.sf3` Dropzone, Validation & Clear):** Selecting via `soundfont-local-file-input` or dropping a `.sf2`/`.sf3` file onto `soundfont-dropzone` validates extension, non-empty size, and `<= 128 MiB` ceiling, invokes `loadLocalSoundFont`, resets `fileInput.value = ""` in `finally`, fences concurrent requests, displays filename/format/preset count/size, surfaces validation or `?audio=synth` lock errors in `soundbank-status`, and supports clearing via `soundfont-local-clear-btn`.
- **AC-6 (US-4 — Backward Compatibility, Read-Only & Keyboard Parity):** `[data-testid="playback-quality-select"]` stays rendered whenever quality callbacks are passed (and omitted when absent), stays synchronized with `fast-offline` and `studio-samples`, and passes existing `natural-playback.spec.ts`, `timbre.test.ts`, and `editorShell.test.ts` suites unchanged. Read-only `#s=` links keep all sound engine controls enabled while score timbre mutation controls remain disabled.
- **AC-7 (US-4 — Responsive Drawer CSS & Zero Overflow):** `web/src/styles/editor.css` lays out the 4-mode switcher in a 2x2 grid with truncated metadata and wrapping status text inside the `300px` floating drawer, docked Arrange inspector, and `390x844` mobile drawer, maintaining `scrollWidth <= innerWidth + 1` and header height `<= 44px` on desktop and mobile.
- **AC-8 (US-5 — Comprehensive Vitest Coverage):** `web/src/editor/timbre.test.ts` and `web/src/editor/adapters/__tests__/lazyStudioPanels.test.ts` verify all `6` testids, 4-engine switching, progress/fallback rendering, `.sf2`/`.sf3` pick/drop/validation/clear flows, `?audio=synth` lock feedback, `localStorage` persistence, read-only `#s=` parity, `pbCtrl.unlock()` on switch, and `pbSoundEngine` subscription cleanup on `dispose()`.
- **AC-9 (US-6 — Playwright E2E 4-Engine Switching & Zero-Fetch Boot):** `web/e2e/pluggable-sound-engines.spec.ts` boots real `Abide With Me (Demo)` (asserting `.jiwa-page svg g.note` count `>= 20` and positive bounding boxes), proves `0` soundbank fetches on boot and drawer open, switches across `fast-offline`, `studio-samples`, intercepted `cc0-acoustic` (valid manifest + PCM WAV), and `soundfont` during active playback with legacy `playback-quality-select` sync and zero errors.
- **AC-10 (US-6 — Playwright E2E Fallback, Local SF2 Drop, Synth Lock & Rehearsal Link):** `web/e2e/pluggable-sound-engines.spec.ts` verifies graceful fallback to `fast-offline` on simulated HTTP `503`/offline `jiwa-soundbanks` failure with strict error-collector filtering, in-memory RIFF/`sfbk` `.sf2` upload + invalid file rejection + clear flow (zero files in `web/public/audio/**`), `?audio=synth` lock with `0` soundbank fetches, and read-only `#s=` link + `localStorage` persistence with `0` cold-boot remote fetches.
- **AC-11 (US-6 — Build, Bundle Budget & Regression Gates):** `go test -race -count=1 ./pkg/core/...`, `npm --prefix web run typecheck`, `npm --prefix web run test`, `npm --prefix web run build` (`web/dist/assets/index-*.js <= 160 KB` raw and `<= 60 KB` gz, `>= 4` chunks, isolated `timbre-*.js`), and `npx playwright test e2e/natural-playback.spec.ts` all pass with zero errors.
- **AC-12 (US-6 — Final Goal Oracle `100.00%`, Live Verify & Path Guardrails):** `./scripts/goal-pluggable-soundbanks-oracle.sh` exits `0` with all `8/8` checks passing (`BIZWF_ORACLE_METRIC=100.00`), `./scripts/goal-verify.sh` remains green on desktop and mobile, and every modified file stays strictly within Charter Allowed Paths (zero edits to `pkg/core/**`, `web/public/audio/**`, `docs/ontology.cue`, `scripts/goal-*.sh`, or `.bizwf/goals/**`).

---

## 6. System Boundaries, NFRs & 12-Factor Constraints

### Option B Bounded Domain (`sound-engine-ui-and-e2e`)

All code changes stay strictly inside the TypeScript Web UI (`web/src/editor/**`, `web/src/main.ts`, `web/src/styles/editor.css`) and Playwright E2E suite (`web/e2e/pluggable-sound-engines.spec.ts`), leaving Go core, engraving, playback engine internals, and hosted audio binaries untouched.

| Phase | Owned Paths | Key Deliverables |
| :---: | :--- | :--- |
| **Phase 1** | `lazyStudioPanels.ts`, `editorShell.ts`, `main.ts`, `timbrePanelView.ts`, `editor.css`, `timbre.test.ts`, `lazyStudioPanels.test.ts` | Structural `EditorSoundEnginePort`, 4-mode UI + dropzone + status, responsive CSS, Vitest |
| **Phase 2** | `web/e2e/pluggable-sound-engines.spec.ts` | Full Chromium E2E suite, `natural-playback` regression, `8/8` oracle & live verify |

### Quantified Non-Functional Requirements (NFRs)

| Category | Metric | Target | Hard Ceiling |
| :--- | :--- | :--- | :--- |
| **Goal Oracle** | `goal-pluggable-soundbanks-oracle.sh` | `8/8` checks (`100.00%`) | Exit code `0`, all `8` checks `PASS` |
| **Entry Bundle** | `web/dist/assets/index-*.js` | `~101 KB` raw / `~28 KB` gz | `<= 160 KB` raw, `<= 60 KB` gz, `>= 4` chunks |
| **Cold Boot I/O** | Remote soundbank fetches on boot/open | `0` requests | Strictly `0` until explicit mode click |
| **Viewport Fit** | Desktop (`1440x900`) & Mobile (`390x844`) | `0 px` horizontal overflow | `scrollWidth <= innerWidth + 1`, header `<= 44 px` |
| **Editor Ports** | `web/src/editor/domain/ports.ts` | Untouched (`15` interfaces) | Exact match `15` exported interfaces |
| **File Guard** | Local `.sf2`/`.sf3` drop size | `1 B .. 128 MiB` | Reject `<= 0 B` or `> 128 MiB` pre-read |

### Build-vs-Buy & 12-Factor App Constraints

- **Build vs. Buy:** Build the compact switcher grid, native `<input type="file">` dropzone, status formatter, and in-memory Playwright test fixtures using zero-dependency browser DOM and Web Platform APIs (`DragEvent`, `File.arrayBuffer()`, `localStorage`, ARIA live regions). Avoid third-party dropzone or UI libraries to keep `jiwa-web` dependency-free and the lazy `timbre` chunk tiny.
- **Externalized Asset Configuration (`12-Factor III`) & Privacy:** Remote soundbank URLs stay externalized through `SoundbankLoaderPort` (`VITE_SOUNDBANK_BASE_URL`, defaulting to `https://edCariadhy.github.io/jiwa-soundbanks/`), while Playwright intercepts `**/jiwa-soundbanks/**` locally so CI runs 100% offline. User-dropped SoundFont files never leave the browser.
- **Strict Charter & Option B Guardrails:** Zero edits to `pkg/core/**`, `web/public/audio/**`, `web/src/editor/domain/ports.ts`, `web/src/playback/**`, `docs/ontology.cue`, `scripts/goal-pluggable-soundbanks-oracle.sh`, `scripts/goal-verify.sh`, `.bizwf/goals/**`, `.github/workflows/**`, `Makefile`, `go.mod`, or `go.sum`.
