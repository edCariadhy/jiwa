# 05b. Implementation Task DAG — `core` (`natural-playback-ui-toggle-and-e2e`)

> **Epic:** `natural-playback-ui-toggle-and-e2e` (`jiwa` — Goal `natural-sampled-orchestral-and-choir-playback`, Vertical Epic 4 of 4, `--type fast`)  
> **Bounded Domain:** `core`  
> **Specifications:** [01-destination-document.md](../../01-destination-document.md) | [docs/ontology.cue](../../../../ontology.cue) | [AGENTS.md](../../../../../AGENTS.md)  
> **Primary Write Scope:** `web/src/playback/index.ts`, `web/src/playback/__tests__/naturalStudioPlayback.test.ts`, `web/src/editor/adapters/timbrePanelView.ts`, `web/src/editor/adapters/editorShell.ts`, `web/src/main.ts`, `web/src/editor/timbre.test.ts`, `web/src/editor/__tests__/editorShell.test.ts`, `web/e2e/natural-playback.spec.ts`  
> **Zero-Touch Out-of-Scope & Protected Paths:** `web/src/contracts/**`, `web/src/core-client/**`, `web/src/engraver/**`, `web/src/editor/domain/ports.ts`, `web/src/editor/adapters/chromeHeaderView.ts`, `web/src/styles/**`, `web/public/audio/**`, `web/public/jiwa-core.wasm`, `scripts/build-audio-pack.mjs`, `scripts/goal-natural-playback-oracle.sh`, `scripts/goal-verify.sh`, `pkg/**`, `cmd/**`, `docs/ontology.cue`, `testdata/corpus/**`, `.bizwf/goals/**`, `.github/workflows/**`, `Makefile`, `go.mod`, `go.sum`

---

## 1. Execution Order & Dependency DAG Summary

| Task ID | Title | `deps` | Key Deliverables |
| :--- | :--- | :--- | :--- |
| **`NPU-01`** | Shared-Loader Playback Runtime & Quality-Aware `StemExportPort` | `[]` | Add `QualityAwareStemExporter` (`StemExportPort` strategy delegate), `createQualityAwareStemExporter`, and `createWebAudioPlaybackRuntime` in `web/src/playback/index.ts` sharing a single `StudioSampleLoader` between live `WebAudioPlayer` and offline `NaturalStudioStemExporter` (via `createStudioLoaderOfflineResolver`), keeping `createWebAudioPlayer` 100% backwards-compatible and zero-fetch on cold boot. Add unit tests in `web/src/playback/__tests__/naturalStudioPlayback.test.ts`. |
| **`NPU-02`** | Subtle `TimbrePanelView` Quality Selector, Ontology-Clean `EditorShell` Wiring & `main.ts` Bootstrap | `["NPU-01"]` | Define consumer-owned structural port (`EditorPlaybackQualityMode`, `EditorPlaybackQualityPort` with 3 methods `<= 4` ISP) in `web/src/editor/adapters/timbrePanelView.ts` (zero `../../playback` import, preserving `docs/ontology.cue` `web_editor -> ["web_contracts"]` and keeping `web/src/editor/domain/ports.ts` untouched). Add subtle `<select data-testid="playback-quality-select">` inside `TimbrePanelView` (`<= 500 LOC`), wire optional `pbQuality` + `unsubs` cleanup in `web/src/editor/adapters/editorShell.ts`, wire `createWebAudioPlaybackRuntime` in `web/src/main.ts`, and add unit tests in `web/src/editor/timbre.test.ts` and `web/src/editor/__tests__/editorShell.test.ts`. |
| **`NPU-03`** | Playwright Browser E2E Suite (`web/e2e/natural-playback.spec.ts`) | `["NPU-02"]` | Author `web/e2e/natural-playback.spec.ts` driving real user flows on choir (`Abide With Me (Demo)`) and orchestral (`string-quartet`, `clarinet-piano`) scores with positive-bbox SVG `g.note` assertions, verifying `Fast Offline` <-> `Studio Samples` switching before and during active playback, play/stop, `?audio=studio` boot, `?audio=synth` lock with zero studio fetches, local cache-busted (`?v=<64-hex>`) `studio-bank.json` and WAV HTTP 200 requests with zero external CDN traffic, read-only `#s=` rehearsal posture usability, Chrome header detox (`<= 40px`, `<= 6` control groups), and zero console/page/network errors. |
| **`NPU-04`** | Full Regression, Build, Ontology, Charter Path Guardrail & Goal Oracle Gate (`5/6 -> 6/6`) | `["NPU-03"]` | Verify `npm --prefix web run typecheck && npm --prefix web run test && npm --prefix web run build`, `bizwf ontology check`, and `./scripts/goal-natural-playback-oracle.sh` (`checks=6/6`, `threshold_ok=True`, `BIZWF_ORACLE_METRIC=100.0`); restore `web/public/jiwa-core.wasm` if dirtied by Check 1 and confirm zero edits outside Allowed Paths. |

```mermaid
flowchart LR
  NPU01["NPU-01: Shared-Loader Runtime & QualityAwareStemExporter"]
  NPU02["NPU-02: TimbrePanelView Selector, EditorShell & main.ts Wiring"]
  NPU03["NPU-03: Playwright E2E natural-playback.spec.ts"]
  NPU04["NPU-04: Regression, Ontology & 6/6 Goal Oracle Gate"]

  NPU01 --> NPU02 --> NPU03 --> NPU04
```

---

## 2. Architectural & Coding-Ontology Invariants (Hard Constraints)

1. **Strict Ontology Boundary (`docs/ontology.cue` + `bizwf ontology check`):**
   - `docs/ontology.cue` enforces `web_editor` (`web/src/editor/**`) `allowed_imports: ["web_contracts"]` and `web_playback` (`web/src/playback/**`) `allowed_imports: ["web_contracts"]`.
   - **CRITICAL:** Neither `web/src/editor/adapters/timbrePanelView.ts` nor `web/src/editor/adapters/editorShell.ts` may import from `../../playback` — doing so will fail `bizwf ontology check`.
   - Apply **DIP (Consumer-Owned Port)**: define the narrow structural types `EditorPlaybackQualityMode` and `EditorPlaybackQualityPort` (`3 <= 4` methods) directly in `web/src/editor/adapters/timbrePanelView.ts`, import them intra-domain in `web/src/editor/adapters/editorShell.ts`, and bind `WebAudioPlayer` (`PlaybackPort & PlaybackQualityPort`) structurally at the composition root `web/src/main.ts` (`pbQuality: playback`) with zero casts.
2. **Frozen Contracts & Existing Port Count (`web/src/contracts/**`, `web/src/editor/domain/ports.ts`):**
   - Do **not** modify `web/src/contracts/**` or `web/src/editor/domain/ports.ts` (`valueObjects.test.ts` statically asserts exactly 15 `export interface` declarations in `ports.ts`).
   - Do **not** modify `web/src/editor/adapters/chromeHeaderView.ts` or `web/src/styles/**` (Chrome header detox `height <= 40px`, `.jiwa-header-control <= 6`, transport button count `=== 1` must remain intact).
3. **Behavioral Richness, File Budgets & SOLID (`coding-ontology/v1`):**
   - Concrete patterns applied: **Strategy Delegate** (`QualityAwareStemExporter` routing `StemExportPort` between `NaturalStudioStemExporter` and `PureStemExporter`), **Consumer-Owned Port / DIP** (`EditorPlaybackQualityPort`, 3 methods `<= 4`), **Composition Root Factory** (`createWebAudioPlaybackRuntime`), and **Observer with Deterministic Disposal** (`onQualityModeChange` unsubscribed in `EditorShell.dispose()`).
   - Keep `web/src/editor/adapters/timbrePanelView.ts <= 500 LOC` and prefer flat guard clauses (`nesting <= 3`, cohesive helpers `<= 50 LOC`).
4. **Build-Before-Playwright Rule:**
   - `web/playwright.config.ts` serves the built bundle via `npm run preview` (`http://127.0.0.1:4173`). Always run `npm --prefix web run build` before executing `playwright test` or `./scripts/goal-natural-playback-oracle.sh`.

---

## 3. Detailed Vertical Tasks

### `NPU-01` — Shared-Loader Playback Runtime & Quality-Aware `StemExportPort`
- **`deps`:** `[]`
- **`blast_radius`:** `web/src/playback/index.ts`, `web/src/playback/__tests__/naturalStudioPlayback.test.ts`.
- **Implementation Requirements:**
  1. **`web/src/playback/index.ts`:**
     - Define and export `QualityAwareStemExporterDeps`:
       - `readonly getQualityMode: () => PlaybackQualityMode`
       - `readonly naturalExporter: StemExportPort`
       - `readonly fastExporter?: StemExportPort` (defaults to `createPureStemExporter()`).
     - Implement and export `QualityAwareStemExporter implements StemExportPort` plus factory `createQualityAwareStemExporter(deps: QualityAwareStemExporterDeps): StemExportPort`:
       - `renderStem(request: StemExportRequest): StemExportResult` checks `this.getQualityMode()` on every invocation:
         - `"studio-samples"` -> delegates to `this.naturalExporter.renderStem(request)`.
         - `"fast-offline"` -> delegates to `this.fastExporter.renderStem(request)`.
     - Define and export `WebAudioPlaybackRuntime`:
       - `{ readonly player: PlaybackPort & PlaybackQualityPort; readonly stemExporter: StemExportPort }`
     - Implement and export `createWebAudioPlaybackRuntime(overrides?: Partial<PlaybackConfig>): WebAudioPlaybackRuntime`:
       - Constructs `config = resolvePlaybackConfig(overrides)` and instantiates `studioSampleLoader = new StudioSampleLoader(...)` **once**.
       - Wires `player = new WebAudioPlayer({ ..., studioSampleLoader, ... })` identically to existing `createWebAudioPlayer`.
       - Wires `stemExporter = createQualityAwareStemExporter({ getQualityMode: () => player.getQualityMode(), fastExporter: createPureStemExporter(), naturalExporter: createNaturalStemExporter({ resolver: createStudioLoaderOfflineResolver(studioSampleLoader), qualityMode: "studio-samples", reverbWetGain: config.reverbWetGain }) })`.
       - Performs **zero** `fetch()` calls and **zero** `AudioContext` creation during construction (preserving `< 300ms` cold boot).
     - Keep `createWebAudioPlayer(overrides?: Partial<PlaybackConfig>): PlaybackPort & PlaybackQualityPort` 100% backwards-compatible by delegating to `createWebAudioPlaybackRuntime(overrides).player`.
  2. **`web/src/playback/__tests__/naturalStudioPlayback.test.ts`:**
     - Add a focused test block covering:
       - `QualityAwareStemExporter` delegates to `fastExporter` when `getQualityMode() === "fast-offline"` and dynamically switches to `naturalExporter` when `getQualityMode()` flips to `"studio-samples"` (asserting different PCM / hall-reverb tail duration on the same `StemExportRequest`).
       - `createWebAudioPlaybackRuntime()` returns `{ player, stemExporter }`, honors `?audio=synth` (`forceSynth: true` locks `player.getQualityMode()` to `"fast-offline"` and `stemExporter` matches `PureStemExporter`), honors `qualityMode: "studio-samples"` (with `stemExporter` producing natural stereo reverb tail even before live prefetch), and performs zero network fetches on construction.
       - `createWebAudioPlayer()` backwards-compatibility smoke check.
- **`oracle`:**
  ```bash
  npm --prefix web run typecheck && \
  (cd web && npx vitest run src/playback/__tests__/naturalStudioPlayback.test.ts src/playback/core/__tests__/purity.test.ts src/playback/__tests__/webAudioPlayer.contract.test.ts)
  ```
- **`done_when`:** `QualityAwareStemExporter`, `createQualityAwareStemExporter`, `WebAudioPlaybackRuntime`, and `createWebAudioPlaybackRuntime` are exported from `web/src/playback/index.ts`, `createWebAudioPlayer` remains backwards-compatible, and typecheck + playback unit/purity/contract tests pass with zero errors.

---

### `NPU-02` — Subtle `TimbrePanelView` Quality Selector, Ontology-Clean `EditorShell` Wiring & `main.ts` Bootstrap
- **`deps`:** `["NPU-01"]`
- **`blast_radius`:** `web/src/editor/adapters/timbrePanelView.ts` (`<= 500 LOC`), `web/src/editor/adapters/editorShell.ts`, `web/src/main.ts`, `web/src/editor/timbre.test.ts`, `web/src/editor/__tests__/editorShell.test.ts`.
- **Implementation Requirements:**
  1. **`web/src/editor/adapters/timbrePanelView.ts` (`<= 500 LOC`, zero `../../playback` import):**
     - Export consumer-owned structural types (ISP: 3 methods `<= 4`):
       ```ts
       export type EditorPlaybackQualityMode = "fast-offline" | "studio-samples";

       export interface EditorPlaybackQualityPort {
         getQualityMode(): EditorPlaybackQualityMode;
         setQualityMode(mode: EditorPlaybackQualityMode): void;
         onQualityModeChange(cb: (mode: EditorPlaybackQualityMode) => void): () => void;
       }
       ```
     - Extend `TimbrePanelCallbacks` with optional:
       - `readonly getQualityMode?: () => EditorPlaybackQualityMode;`
       - `readonly onSelectQualityMode?: (mode: EditorPlaybackQualityMode) => void;`
     - When **both** `cb.getQualityMode` and `cb.onSelectQualityMode` are supplied:
       - Create `<select class="jiwa-timbre-select" data-testid="playback-quality-select" aria-label="Playback Quality">` containing exactly two `<option>` elements:
         - `value="fast-offline"`, label `"Fast Offline"`
         - `value="studio-samples"`, label `"Studio Samples"`
       - Initialize `qualitySelect.value = cb.getQualityMode()`.
       - On `"change"`: invoke `cb.onSelectQualityMode(next)` and immediately re-read `const actual = cb.getQualityMode(); if (qualitySelect.value !== actual) qualitySelect.value = actual;` so `?audio=synth` (`forceSynth`) lock never leaves the dropdown visually stale.
       - Mount via existing `this.buildField("Playback Quality", qualitySelect)` (`.jiwa-timbre-field` / `.jiwa-timbre-field-label` / `.jiwa-timbre-select`, zero CSS changes) directly below `this.readOnlyBanner` and above `Part` / `Preset`.
     - When quality callbacks are omitted (`new TimbrePanelView({ dispatch })`): do **not** mount the Playback Quality field (100% backwards-compatible).
     - Add public method `syncQualityMode(mode: EditorPlaybackQualityMode): void` that updates `this.qualitySelect.value` when mounted and out of sync.
     - In `render(snap)`:
       - Keep `qualitySelect.disabled = false` unconditionally (including when `vm.readOnly === true` on read-only `#s=` rehearsal links), while keeping score timbre controls (`presetSelect`, sliders, `resetBtn`, custom preset controls) disabled on read-only links.
       - Sync `qualitySelect.value` to `this.cb.getQualityMode?.()` when present.
  2. **`web/src/editor/adapters/editorShell.ts` (zero `../../playback` import, zero edits to `web/src/editor/domain/ports.ts`):**
     - Import `type EditorPlaybackQualityPort` alongside `TimbrePanelView` from `./timbrePanelView`.
     - Add `readonly pbQuality?: EditorPlaybackQualityPort;` to `EditorShellDeps`.
     - Pass optional `getQualityMode` / `onSelectQualityMode` callbacks into `new TimbrePanelView(...)` when `this.deps.pbQuality` is present.
     - After constructing `this.timbrePanel` (in `mount`), if `this.deps.pbQuality` is present:
       - Sync initial mode via `this.timbrePanel.syncQualityMode(this.deps.pbQuality.getQualityMode())`.
       - Subscribe via `this.deps.pbQuality.onQualityModeChange((mode) => this.timbrePanel.syncQualityMode(mode))` and push the returned unsubscribe function onto `this.unsubs` for deterministic cleanup in `dispose()`.
  3. **`web/src/main.ts`:**
     - Import `createWebAudioPlaybackRuntime` from `./playback` (replacing `createPureStemExporter` + `createWebAudioPlayer`).
     - Construct `const { player: playback, stemExporter } = createWebAudioPlaybackRuntime({ forceSynth: config.forceSynth });` (retaining `?audio=synth`, `?audio=studio`, and `?quality=studio-samples` query resolution via `resolvePlaybackConfig` inside `createWebAudioPlaybackRuntime`).
     - Pass `pbQuality: playback` and `stemExporter` into `new EditorShell({ ... })`.
  4. **Unit Tests (`web/src/editor/timbre.test.ts` & `web/src/editor/__tests__/editorShell.test.ts`):**
     - In `timbre.test.ts`: verify (a) `TimbrePanelView({ dispatch })` omits `[data-testid="playback-quality-select"]`, (b) providing quality callbacks renders `Fast Offline` / `Studio Samples`, invokes `onSelectQualityMode`, immediately snaps back to `"fast-offline"` when locked (`forceSynth` fake), updates via `syncQualityMode(...)`, and stays `disabled === false` under `readOnlyHashLock === true` while `timbre-preset-select` stays disabled.
     - In `editorShell.test.ts`: verify `EditorShell` with a fake `pbQuality` syncs initial quality mode (`"studio-samples"`), reflects UI select changes onto `pbQuality.setQualityMode`, updates the DOM on external `onQualityModeChange` notifications, and unsubscribes cleanly on `shell.dispose()`.
- **`oracle`:**
  ```bash
  test "$(wc -l < web/src/editor/adapters/timbrePanelView.ts)" -le 500 && \
  npm --prefix web run typecheck && \
  bizwf ontology check && \
  (cd web && npx vitest run src/editor/timbre.test.ts src/editor/__tests__/editorShell.test.ts src/editor/domain/__tests__/valueObjects.test.ts src/editor/adapters/__tests__/chromeViews.test.ts src/editor/adapters/__tests__/arrangeErgonomicsViews.test.ts)
  ```
- **`done_when`:** `timbrePanelView.ts` is `<= 500 LOC`, `bizwf ontology check` exits `0` (zero `web_editor -> web_playback` imports), `ports.ts` and `chromeHeaderView.ts` are untouched, `main.ts` wires `pbQuality` and quality-aware `stemExporter`, and typecheck + all editor/timbre/shell/chrome unit tests pass.

---

### `NPU-03` — Playwright Browser E2E Suite (`web/e2e/natural-playback.spec.ts`)
- **`deps`:** `["NPU-02"]`
- **`blast_radius`:** `web/e2e/natural-playback.spec.ts` (new file).
- **Implementation Requirements:**
  - Author `web/e2e/natural-playback.spec.ts` using `attachOfflineGuard` (`./helpers/offlineHarness`) and HTTP `>= 400` response tracking so every test fails on any external network request, HTTP error, console error, or uncaught `pageerror`.
  - Exercise real user entry points and assert actual rendered musical SVG content (`g.note` count and positive bounding boxes, per `AGENTS.md`):
    1. **Choir Demo (`Abide With Me (Demo)`) Mode Switch Before & During Active Playback:**
       - Boot `/` (default `fast-offline`), click `Abide With Me (Demo)`, wait for `>= 20` rendered `.jiwa-page svg g.note` elements with positive bounding box.
       - Open Timbre panel via `[data-testid="timbre-trigger"]`, assert `[data-testid="playback-quality-select"]` has value `"fast-offline"`.
       - Switch to `"studio-samples"` before playback, start playback via `[data-control-group="transport"] button` (`aria-pressed="true"`), and poll network records confirming local HTTP 200 requests to:
         - `/audio/studio-bank.json`
         - at least one cache-busted choir WAV matching `/audio/studio/choir-[^?]+\.wav\?v=[0-9a-f]{64}$`
         - cache-busted hall IR matching `/audio/studio/ir-concert-hall\.wav\?v=[0-9a-f]{64}$`
       - While actively playing (`aria-pressed="true"`), switch quality `"studio-samples"` -> `"fast-offline"` -> `"studio-samples"`, confirm transport remains active (`aria-pressed="true"`), then stop playback (`aria-pressed="false"`).
    2. **Orchestral Presets (`string-quartet` & `clarinet-piano`) Studio Samples Playback & Mode Toggle:**
       - Boot `/?preset=string-quartet`, assert 4 staves rendered in measure 1, focus `.jiwa-sheet` and enter notes (`c`, `e`, `g`, `a`) asserting `>= 4` positive-bbox `g.note` elements. Open Timbre panel, select `"studio-samples"`, press Play, assert local HTTP 200 cache-busted `/audio/studio/strings-[^?]+\.wav\?v=[0-9a-f]{64}$` fetch, toggle back to `"fast-offline"` during playback, and stop cleanly.
       - Boot `/?preset=clarinet-piano`, enter notes (`c`, `d`, `e`) asserting `>= 3` positive-bbox `g.note` elements, select `"studio-samples"`, press Play, assert local HTTP 200 cache-busted `/audio/studio/woodwinds-[^?]+\.wav\?v=[0-9a-f]{64}$` fetch, and stop cleanly.
    3. **`?audio=studio` Cold Boot & `?audio=synth` Lock Verification:**
       - Boot `/?audio=studio`, click `Abide With Me (Demo)`, open Timbre panel -> assert `playback-quality-select` boots with value `"studio-samples"`, press Play -> assert local HTTP 200 fetches for `/audio/studio-bank.json` and cache-busted `/audio/studio/*.wav?v=<64-hex>`, then stop cleanly.
       - Boot `/?audio=synth`, click `Abide With Me (Demo)`, open Timbre panel -> assert `playback-quality-select` is `"fast-offline"`; attempt `selectOption("studio-samples")` -> assert DOM value snaps back immediately to `"fast-offline"`; press Play, wait briefly, stop cleanly, and assert **zero** network requests to `/audio/studio-bank.json` or `/audio/studio/`.
    4. **Rehearse & Read-Only `#s=` Rehearsal Link Posture + Chrome Header Detox Geometry:**
       - From `Abide With Me (Demo)`, open Share Sheet (`share-trigger`), copy/read the generated `#s=` rehearsal link URL (or click copy and read the share URL readout input), navigate to that `#s=` URL, assert read-only Rehearse posture (`.jiwa-rehearse-dock` visible, `timbre-trigger` opens floating `timbre-panel`, `.jiwa-timbre-readonly` visible, `timbre-preset-select` is disabled), and assert `playback-quality-select` is **enabled** and switches cleanly between `"fast-offline"` and `"studio-samples"`.
       - Assert Chrome header detox invariants on Desktop (`1280x800`) and Mobile (`390x844`): `.jiwa-header` height `<= 40px`, `.jiwa-header .jiwa-header-control` count `<= 6`, `[data-control-group="transport"] button` count `=== 1`, and zero console/page/network errors.
- **`oracle`:**
  ```bash
  npm --prefix web run build && \
  npx --prefix web playwright test e2e/natural-playback.spec.ts --reporter=list
  ```
- **`done_when`:** All tests in `web/e2e/natural-playback.spec.ts` pass deterministically against the freshly built `dist/` bundle with zero console/page/network errors.

---

### `NPU-04` — Full Regression, Build, Ontology, Charter Path Guardrail & Goal Oracle Gate (`5/6 -> 6/6`)
- **`deps`:** `["NPU-03"]`
- **`blast_radius`:** Verification-only (zero source edits; validates Gates 1–3 of `01-destination-document.md`, `AGENTS.md`, `docs/ontology.cue`, and Charter Path Guardrails).
- **Implementation Requirements:**
  - Run `npm --prefix web run typecheck && npm --prefix web run test && npm --prefix web run build` (ensuring zero regressions across all editor, timbre, playback, purity, stem export, and cold-boot `< 300ms` tests).
  - Run `bizwf ontology check` (`0` errors).
  - Run `./scripts/goal-natural-playback-oracle.sh` and assert exit code `0` with:
    - `BIZWF_ORACLE_METRIC=100.0`
    - `NATURAL_PLAYBACK_SUMMARY: checks=6/6 threshold_ok=True`
  - Restore `web/public/jiwa-core.wasm` if dirtied by oracle Check 1 (`git checkout -- web/public/jiwa-core.wasm 2>/dev/null || true`).
  - Verify `git diff --name-only main` contains zero edits to any Forbidden, Protected, or out-of-scope path (`web/src/contracts/**`, `web/src/core-client/**`, `web/src/engraver/**`, `web/src/editor/domain/ports.ts`, `web/src/editor/adapters/chromeHeaderView.ts`, `web/src/styles/**`, `web/public/audio/**`, `web/public/jiwa-core.wasm`, `scripts/**`, `pkg/**`, `cmd/**`, `docs/ontology.cue`, `testdata/corpus/**`, `.bizwf/goals/**`, `.github/workflows/**`, `Makefile`, `go.mod`, `go.sum`).
- **`oracle`:**
  ```bash
  npm --prefix web run typecheck && \
  npm --prefix web run test && \
  npm --prefix web run build && \
  bizwf ontology check && \
  ./scripts/goal-natural-playback-oracle.sh | tee /tmp/natural-playback-oracle.out && \
  grep -q '^BIZWF_ORACLE_METRIC=100\.0$' /tmp/natural-playback-oracle.out && \
  grep -q '^NATURAL_PLAYBACK_SUMMARY: checks=6/6 threshold_ok=True$' /tmp/natural-playback-oracle.out && \
  rm -f /tmp/natural-playback-oracle.out && \
  git checkout -- web/public/jiwa-core.wasm 2>/dev/null || true && \
  test -z "$(git diff --name-only main -- pkg cmd web/src/contracts web/src/core-client web/src/engraver web/src/editor/domain/ports.ts web/src/editor/adapters/chromeHeaderView.ts web/src/styles web/public/audio web/public/jiwa-core.wasm scripts docs/ontology.cue testdata/corpus .bizwf/goals .github/workflows Makefile go.mod go.sum)"
  ```
- **`done_when`:** Typecheck, unit tests, production build, `bizwf ontology check`, and `./scripts/goal-natural-playback-oracle.sh` all exit `0` with `6/6` checks green (`BIZWF_ORACLE_METRIC=100.0`) and zero Forbidden/Protected/out-of-scope files modified or dirty.
