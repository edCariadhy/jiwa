# 05b. Implementation Task DAG — `web-editor-stem-export-ui` (`offline-wav-stem-export`)

> **Epic:** `offline-wav-stem-export` (`jiwa` — Goal `free-choral-wedge`, Vertical Epic 4 — Final Epic)  
> **Domain:** `web-editor-stem-export-ui` (Wave 2 — begins after Wave 1 `web-playback-stem-exporter` merges onto `main`)  
> **Exclusive Write Scope:** `web/src/main.ts`, `web/src/editor/domain/ports.ts`, `web/src/editor/adapters/{browserFileAdapter,shareSheetView,editorShell}.ts`, `web/src/styles/editor.css`, `web/src/editor/__tests__/{fakes,editorShell.test}.ts`, `web/src/editor/adapters/__tests__/{browserFileAdapter,shareSheetView}.test.ts`, `web/e2e/{ac29-rehearsal-dock-mobile-stage-share,ac30-offline-wav-stem-export}.spec.ts`  
> **Must Never Touch:** `web/src/contracts/**`, `web/src/playback/**`, `web/src/editor/domain/{actions,effects,editorSession,rehearsalPolicy,rehearsalState}.ts`, `pkg/core/**`, `cmd/**`, `web/index.html`, `docs/ontology.cue`, `scripts/goal-rehearsal-ux-oracle.sh`, `scripts/goal-verify.sh`, `testdata/corpus/**`, `.bizwf/goals/**`, `.github/workflows/**`, `Makefile`, `go.mod`, `go.sum`  
> **Design Source:** [05a-trd-ii.md](./05a-trd-ii.md) | **Independent Fixtures:** [03c-test-fixtures.md](../../03c-test-fixtures.md)

---

## Task Execution Order & Dependency DAG

Execution order: `[SE1, SE2] -> SE3 -> SE4 -> SE5 -> SE6`.

- `SE1` widens `BrowserFilePort.downloadTextFile` in `ports.ts` (preserving `15` exported interfaces and `<= 4` methods each), upgrades `BrowserFileAdapter` to copy `Uint8Array` payloads via `new Uint8Array(content)` into a `Blob` with a `5000ms` deferred `URL.revokeObjectURL` timer, and updates `fakes.ts` (`FakeFiles`, `FakeStemExporter`, `FakeScoreCore.compileCount`, `FakePlayback.loadPlanCount`) (`AC-4`, `FX-04a`–`FX-04d`, `M4.1`–`M4.3`).
- `SE2` adds the pure `StemExportTarget` Value Object (`full`/`part`, `filename`, `mixState`, `toExportRequest`, `busyKey`, `downloadedStatus`), dynamic `getStemExportSlot` getter, `activeAudioSlot` click routing, and `aria-busy` sync to `shareSheetView.ts` (preserving default-hidden behavior), plus `.jiwa-btn:disabled` and `.jiwa-share-audio-status` wrapping rules in `editor.css` (`AC-6`, `AC-7`, `FX-06a`, `FX-06d`, `M6.2`, `M7.1`–`M7.2`).
- `SE3` wires `stemExporter?: StemExportPort` into `EditorShell` (`web/src/editor/adapters/editorShell.ts`) with lazy `cachedPlan` compilation, `planLoadedInPlayback` Play guard, cache/status invalidation across `handleCoreResult` and `HydrateRehearsalLink`, `CompileAndHotSwapPlan` flag sync, single-flight `stemBusyTarget` + `finally` cleanup, and zero-`console.error` failure handling; injects `createPureStemExporter()` in `web/src/main.ts` (`AC-5`, `AC-6`, `FX-05a`–`FX-05c`, `FX-06b`–`FX-06f`, `M5.1`–`M5.3`, `M6.1`–`M6.4`).
- `SE4` expands unit tests in `browserFileAdapter.test.ts`, `shareSheetView.test.ts`, and `editorShell.test.ts` (updating the legacy hidden-slot assertion at line `270` and covering all `FX-04`, `FX-05`, and `FX-06` boundaries plus mutant-killing cases) (`AC-4`, `AC-5`, `AC-6`, `AC-8`).
- `SE5` updates `web/e2e/ac29-rehearsal-dock-mobile-stage-share.spec.ts` (lines `159`–`163` active audio slot + `390×844` fit) and authors offline Playwright E2E `web/e2e/ac30-offline-wav-stem-export.spec.ts` covering `E2E-1` through `E2E-4` (*Abide With Me* Bars `1–2` Full/Soprano/Bass WAV verification, `75%` tempo scaling, `ssaattbb-choir` `S1` vs `S2` note entry + isolation, and zero console/page/external-network/HTTP `>= 400` errors) (`AC-7`, `AC-8`, `AC-9`).
- `SE6` runs the full Wave 2 & Epic 4 certification gate: `go test -race`, `bizwf ontology check --json`, TS typecheck, consecutive Vitest runs, Vite build, offline Playwright `ac29` & `ac30`, **`11/11` (`100.00%`) `./scripts/goal-rehearsal-ux-oracle.sh`**, and zero-diff protected/forbidden/Wave-1 path audit (`AC-10`).

---

### `SE1` — ISP-Safe Binary `BrowserFilePort`, `BrowserFileAdapter` & Test Fakes (`AC-4`, `FX-04a`–`FX-04d`, `M4.1`–`M4.3`)

- **deps:** `[]`
- **blast_radius:**
  - `web/src/editor/domain/ports.ts`
  - `web/src/editor/adapters/browserFileAdapter.ts`
  - `web/src/editor/__tests__/fakes.ts`
- **oracle:**
  ```bash
  npm --prefix web run typecheck && npm --prefix web run test -- editor/domain/__tests__/valueObjects.test.ts editor/domain/__tests__/domainPurity.test.ts editor/adapters/__tests__/browserFileAdapter.test.ts editor/adapters/__tests__/viewportAndFile.test.ts
  ```
- **done_when:**
  - `web/src/editor/domain/ports.ts` widens `BrowserFilePort.downloadTextFile(filename: string, content: string | Uint8Array, mimeType: string): void` while keeping strictly `15` `export interface` blocks with `<= 4` methods each (`valueObjects.test.ts` passes — `M4.1`).
  - `BrowserFileAdapter.downloadTextFile` wraps binary payloads via `new Uint8Array(content)` before constructing `new Blob([payload], { type: mimeType })` (`M4.3`), preserves plain `string` downloads, and defers `URL.revokeObjectURL(url)` by `5000ms` when `typeof setTimeout === "function"` (`M4.2`).
  - `web/src/editor/__tests__/fakes.ts` widens `FakeFiles.downloaded` to `{ name: string; content: string | Uint8Array; mimeType?: string }`, records `compileCount` on `FakeScoreCore` and `loadPlanCount` on `FakePlayback`, and exports `FakeStemExporter implements StemExportPort` (recording `requests`, supporting deterministic WAV bytes and injectable `throwError`).
  - `typecheck`, `valueObjects.test.ts`, `domainPurity.test.ts`, `browserFileAdapter.test.ts`, and `viewportAndFile.test.ts` all pass.

---

### `SE2` — `StemExportTarget`, Dynamic `ShareSheetView` Audio Slot & CSS Polish (`AC-6`, `AC-7`, `FX-06a`, `FX-06d`, `M6.2`, `M7.1`–`M7.2`)

- **deps:** `[]`
- **blast_radius:**
  - `web/src/editor/adapters/shareSheetView.ts`
  - `web/src/styles/editor.css`
- **oracle:**
  ```bash
  npm --prefix web run typecheck && npm --prefix web run test -- editor/adapters/__tests__/shareSheetView.test.ts && npm --prefix web run build
  ```
- **done_when:**
  - `web/src/editor/adapters/shareSheetView.ts` exports pure zero-DOM `StemExportTarget` (`full`, `part`, `busyKey`, `filename`, `mixState`, `toExportRequest`, `downloadedStatus`), sanitizing blank or punctuation-only titles to `"score"` and converting `rehearsal.stagePositions` (`ReadonlyMap`) to a plain `Record<string, StagePosition>`.
  - `ShareSheetViewModel` adds `ariaBusyValue(): "true" | "false"`.
  - `ShareSheetCallbacks` accepts optional `getStemExportSlot?: () => ShareSheetStemExportSlot | null`; `ShareSheetView` resolves `activeAudioSlot` on every `render()`, dispatches Full and per-part clicks through `this.activeAudioSlot` (eliminating stale closures — `M6.2`), sets `aria-busy` on `share-audio-slot`, and preserves default-hidden `0`-button behavior when neither slot nor getter is supplied (`FX-06a`).
  - `web/src/styles/editor.css` adds `.jiwa-btn:disabled` disabled styling and `overflow-wrap: anywhere` on `.jiwa-share-audio-status` with zero regression on mobile `390×844` sheet sizing or reduced-motion rules.
  - `typecheck`, `shareSheetView.test.ts`, and `npm --prefix web run build` pass cleanly.

---

### `SE3` — `EditorShell` Lazy Compile, `planLoadedInPlayback` Guard & `main.ts` Composition (`AC-5`, `AC-6`, `FX-05a`–`FX-05c`, `FX-06b`–`FX-06f`, `M5.1`–`M5.3`, `M6.1`–`M6.4`)

- **deps:** `["SE1", "SE2"]`
- **blast_radius:**
  - `web/src/editor/adapters/editorShell.ts`
  - `web/src/main.ts`
- **oracle:**
  ```bash
  npm --prefix web run typecheck && bizwf ontology check --json && npm --prefix web run build
  ```
- **done_when:**
  - `web/src/editor/adapters/editorShell.ts` imports `StemExportPort` strictly from `../../contracts` (zero imports from `web/src/playback/**`), adds optional `stemExporter?: StemExportPort` to `EditorShellDeps`, and wires `new ShareSheetView({ dispatch, getStemExportSlot: () => this.resolveStemExportSlot() })`.
  - `EditorShell` lazily compiles `cachedPlan` on stem export without calling `pbPlan.loadPlan` (`M5.1`), tracks `planLoadedInPlayback` so subsequent `StartPlayback` calls `loadPlan(cachedPlan)` once without recompiling (`M5.2`), sets `planLoadedInPlayback = true` in `CompileAndHotSwapPlan`, and resets `cachedPlan = null`, `planLoadedInPlayback = false`, and `stemStatusText = ""` on `handleCoreResult` success and `HydrateRehearsalLink` success (`M5.3`).
  - `EditorShell` routes Full Mix (`mode: "full"`, `mutedPartIds: []` — `M6.1`) and per-part (`mode: "hard-solo"`, `mutedPartIds: []`) exports through `StemExportTarget`, prevents concurrent renders via `stemBusyTarget` (`M6.3`), downloads WAV bytes with `"audio/wav"`, catches errors into `stemStatusText` with zero `console.error`, clears `stemBusyTarget = null` in `finally` (`M6.4`), and keeps `share-sheet` open.
  - `web/src/main.ts` imports `createPureStemExporter` from `./playback` and passes `stemExporter: createPureStemExporter()` into `new EditorShell(...)`.
  - `typecheck`, `bizwf ontology check --json` (`0` diagnostics), and `npm --prefix web run build` exit `0`.

---

### `SE4` — Adapter & Shell Unit Tests (`FX-04`–`FX-06`, `AC-4`, `AC-5`, `AC-6`, `AC-8`)

- **deps:** `["SE3"]`
- **blast_radius:**
  - `web/src/editor/adapters/__tests__/browserFileAdapter.test.ts`
  - `web/src/editor/adapters/__tests__/shareSheetView.test.ts`
  - `web/src/editor/__tests__/editorShell.test.ts`
- **oracle:**
  ```bash
  npm --prefix web run typecheck && npm --prefix web run test
  ```
- **done_when:**
  - `browserFileAdapter.test.ts` verifies binary `Uint8Array` WAV download (including sliced `subarray` copy isolation — `M4.3`, `"audio/wav"` `Blob` MIME), deferred `URL.revokeObjectURL` at `5000ms` via fake timers (`M4.2`), and existing plain `string` download behavior (`FX-04b`, `FX-04c`).
  - `shareSheetView.test.ts` verifies `StemExportTarget` (`full`/`part`, `"!!!" -> "score-full.wav"`, `ReadonlyMap -> Record` stage conversion, empty `mutedPartIds`), dynamic `getStemExportSlot` switching without stale closures (`M6.2`), `aria-busy` synchronization, and default-hidden `0`-button behavior when omitted (`FX-06a`, `FX-06d`).
  - `editorShell.test.ts` updates the legacy Epic 3 assertion (line `270`) to confirm `share-audio-slot` is visible with `export-stem-full` and per-part buttons when `stemExporter` is injected, and adds unit tests for:
    1. Lazy compile on export before first Play (`compileCount === 1`, `loadPlanCount === 0` — `FX-05a`, `M5.1`) followed by Play (`compileCount === 1`, `loadPlanCount === 1` — `FX-05b`, `M5.2`).
    2. Cache & status invalidation on edit, preset, load, timbre edit, and `#s=` hydration (`FX-05c`, `M5.3`).
    3. Full Mix ignoring rehearsal mutes (`mode: "full"`, `mutedPartIds: []` — `FX-06b`, `M6.1`), per-part `hard-solo` (`FX-06c`), deterministic filenames, `share-sheet` staying open, and omitted `stemExporter` hiding the slot cleanly.
    4. Concurrent click single-flight guard (`M6.3`) and exporter failure setting `stem-export-status`, clearing busy in `finally` (`M6.4`), and emitting zero `console.error` (`FX-06e`, `FX-06f`).
  - Full `npm --prefix web run typecheck && npm --prefix web run test` exits `0`.

---

### `SE5` — Update `ac29` & Author Offline Playwright E2E `ac30-offline-wav-stem-export.spec.ts` (`AC-7`, `AC-8`, `AC-9`, `E2E-1`–`E2E-4`)

- **deps:** `["SE4"]`
- **blast_radius:**
  - `web/e2e/ac29-rehearsal-dock-mobile-stage-share.spec.ts`
  - `web/e2e/ac30-offline-wav-stem-export.spec.ts`
- **oracle:**
  ```bash
  npm --prefix web run typecheck && npm --prefix web run test:e2e -- ac29-rehearsal-dock-mobile-stage-share.spec.ts ac30-offline-wav-stem-export.spec.ts
  ```
- **done_when:**
  - `web/e2e/ac29-rehearsal-dock-mobile-stage-share.spec.ts` updates lines `159`–`163` to verify `share-audio-slot` is visible with `export-stem-full` and per-part export buttons while keeping all Share link round-trip, clipboard failure, and mobile `390×844` overflow (`<= 1px`) assertions at full strength (`AC-7`, `AC-8`).
  - `web/e2e/ac30-offline-wav-stem-export.spec.ts` certifies all four offline scenarios with both `attachOfflineGuard` and explicit HTTP `>= 400` response tracking (`E2E-4`):
    1. **`E2E-1` (*Abide With Me*, `1440×900`, Bars `1–2`, no Play):** Clicks **Abide With Me (Demo)**, enters Rehearse (`\`), loops Bars `1–2`, opens Share Sheet, and sequentially downloads `export-stem-full`, `export-stem-part-soprano`, and `export-stem-part-bass`, verifying PCM16 RIFF/WAVE headers, `1.0s < durationSec < 20.0s`, `rms > 0.003`, Soprano-vs-Bass `diffRms > 0.005`, visible `stem-export-status`, re-enabled buttons, and working playback if Space is pressed afterwards.
    2. **`E2E-2` (`75%` Tempo Scaling):** Clicks `button[data-rate-bps="7500"]` (`75%`) in the Rehearse dock, exports Full Mix again, and verifies `durationAt75 > durationAt100 * 1.20` with valid PCM16 header and `rms > 0.003`.
    3. **`E2E-3` (8-Voice `ssaattbb-choir` `S1` vs `S2` Isolation):** Boots `?audio=synth&preset=ssaattbb-choir`, enters distinct pitches into `S1` (e.g., quarter notes `g`, `a`, `b`, `g`), steps down to `S2` (`j` + `Home`) and enters distinct pitches (e.g., `c`, `d`, `e`, `d`), opens Share Sheet, downloads `export-stem-part-s1` and `export-stem-part-s2`, and verifies valid PCM16 WAVs with `rms > 0.003` and `diffRms > 0.005`.
    4. **`E2E-4` (Strict Offline, Mobile Fit & Zero Errors):** Confirms `390×844` SATB & SSAATTBB Share Sheet with active audio slot has `<= 1px` horizontal overflow, `.jiwa-header <= 40px` with `<= 6` control groups, zero forbidden jargon (`"Share #s="`, `"Cmd+K"`, `"Fork to Arrange"`), and `0` external requests, `0` `console.error`, `0` `pageerror`, and `0` HTTP `>= 400` responses across every scenario.
  - Both `ac29` and `ac30` pass cleanly offline.

---

### `SE6` — Final Epic 4 Proof Gate, `11/11` Goal Oracle & Protected-Path Audit (`AC-10`)

- **deps:** `["SE5"]`
- **blast_radius:**
  - `web/dist/**` *(build verification artifact, gitignored)*
- **oracle:**
  ```bash
  go test -race -count=1 ./pkg/core/... && bizwf ontology check --json && npm --prefix web run typecheck && npm --prefix web run test && npm --prefix web run test && npm --prefix web run build && npm --prefix web run test:e2e -- ac29-rehearsal-dock-mobile-stage-share.spec.ts ac30-offline-wav-stem-export.spec.ts && ./scripts/goal-rehearsal-ux-oracle.sh && test -z "$(git diff --name-only main...HEAD -- web/src/contracts web/src/playback web/src/editor/domain/actions.ts web/src/editor/domain/effects.ts web/src/editor/domain/editorSession.ts web/src/editor/domain/rehearsalPolicy.ts web/src/editor/domain/rehearsalState.ts pkg/core cmd web/index.html scripts/goal-rehearsal-ux-oracle.sh scripts/goal-verify.sh testdata/corpus docs/ontology.cue .bizwf/goals .github/workflows Makefile go.mod go.sum)"
  ```
- **done_when:**
  - `go test -race -count=1 ./pkg/core/...` and `bizwf ontology check --json` exit `0` with `0` diagnostics.
  - `npm --prefix web run typecheck`, two consecutive full `npm --prefix web run test` runs, and `npm --prefix web run build` exit `0`.
  - Offline Playwright `ac29` and `ac30` pass with zero errors.
  - `./scripts/goal-rehearsal-ux-oracle.sh` reports **11/11 checks passing (`BIZWF_ORACLE_METRIC=100.00`, `threshold_ok=True`)**, including `check:stem-exporter-contracts` and `check:e2e-offline-wav-stem-export`, with zero regressions on Checks 1–10.
  - Protected/forbidden/Wave-1 path diff audit exits `0` with empty output.
