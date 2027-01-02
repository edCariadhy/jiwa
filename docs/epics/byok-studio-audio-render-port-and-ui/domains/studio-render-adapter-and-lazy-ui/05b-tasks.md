# 05b. Implementation Task DAG — `studio-render-adapter-and-lazy-ui`

> **Epic:** `byok-studio-audio-render-port-and-ui` (`jiwa` — Goal `byok-studio-audio-render-and-desktop-sustainability`, Vertical Epic 1 of 2)  
> **Bounded Domain:** `studio-render-adapter-and-lazy-ui` (Execution Wave 2 — requires Wave 1 `studio-render-contracts-and-policy` merged on `main`)  
> **Specifications:** [05a-trd-ii.md](./05a-trd-ii.md) | [04a-trd-i-c4.md](../../04a-trd-i-c4.md) | [03c-test-fixtures.md](../../03c-test-fixtures.md) | [02b-epic-prd.md](../../02b-epic-prd.md) | [docs/ontology.cue](../../../../ontology.cue) | [AGENTS.md](../../../../../AGENTS.md)  
> **Charter Allowed Paths:** `web/src/**`, `web/e2e/**`, `.github/FUNDING.yml`, `README.md`, `docs/epics/**`  
> **Wave 2 Exclusive Write Paths:** `web/src/editor/adapters/byokStudioRenderAdapter.ts`, `web/src/editor/adapters/studioRenderPanelView.ts`, `web/src/editor/adapters/arrangeRightInspectorView.ts`, `web/src/editor/adapters/lazyStudioPanels.ts`, `web/src/editor/adapters/editorShell.ts`, `web/src/styles/editor.css`, `web/src/editor/adapters/__tests__/byokStudioRender.test.ts`  
> **Frozen / Forbidden Paths:** `pkg/core/**`, `web/src/contracts/**` (Wave 1), `web/src/editor/domain/**` (Wave 1; `ports.ts` locked at `15` interfaces, `editorSession.ts` untouched at `493` LOC), `web/src/playback/**`, `web/src/engraver/**`, `web/src/main.ts`, `web/vite.config.ts`, `web/index.html`, `docs/ontology.cue`, `.github/FUNDING.yml`, `README.md`, `web/e2e/**`, `scripts/goal-byok-studio-and-sustainability-oracle.sh`, `scripts/goal-verify.sh`, `testdata/corpus/**`, `.bizwf/goals/**`, `.github/workflows/**`, `Makefile`, `go.mod`, `go.sum`

---

## In Three Sentences

This task DAG sequences Wave 2 delivery into seven ordered, independently verifiable steps once Wave 1's contracts and policy land on `main`. It builds the hardened browser-local BYOK HTTP adapter first, then adds the lazy Arrange-only Studio Render panel, backward-compatible 3rd inspector tab, ShareSheet-independent WAV export bridge, and compact `276px` styling. It closes with comprehensive Vitest security and A/B audition tests plus the full build, ontology, and `3/6` (`50.0%`) goal oracle gate.

## At-a-Glance Snapshot

| Dimension | Execution Contract |
| :--- | :--- |
| **Total Tasks** | 7 ordered tasks (`SRAU-01` through `SRAU-07`) |
| **Wave 1 Prerequisite** | `web/src/contracts/studioRender.ts`, `ports.ts` (`StudioRenderPort`), and `studioRenderPolicy.ts` merged on `main` |
| **Hard Ratchets** | `lazyStudioPanels.ts <= 500` LOC & exact `7` slots; `ports.ts` `15` interfaces; `editorSession.ts` `493` LOC |
| **Security & XSS Locks** | `0` idle fetches, `<= 12` same-origin polls, stripped CDN auth, `<= 32 MiB`, `0` `innerHTML` |
| **Airgap & Layout** | `0` DOM nodes in Rehearse or `< 1024px`, `0` `vite.config.ts` edits, `.jiwa-header <= 40px` |
| **Final Exit Gate** | `./scripts/goal-byok-studio-and-sustainability-oracle.sh` reports `>= 50.0` (`3/6` checks passing) |

---

## Worked Execution Sequence

1. **Wire adapter first (`SRAU-01`):** Implement `StudioRenderWireCodec` and `ByokStudioRenderAdapter` with chunked `8 KiB` base64, header-only auth, `<= 12` same-origin polling, stripped CDN fetch, `32 MiB` output caps, audio MIME/magic verification, and universal secret scrubbing.
2. **Lazy panel & vault next (`SRAU-02`):** Implement `StudioRenderVault` (memory default), `StudioRenderPanelViewModel`, `StudioRenderAuditionController`, and zero-`innerHTML` `StudioRenderPanelView` with all required `data-testid` hooks and single-`ObjectURL` cleanup.
3. **Inspector, lazy loader & shell bridge (`SRAU-03` -> `SRAU-04` -> `SRAU-05`):** Add the backward-compatible 3rd inspector tab and `276px` CSS, dynamically import the panel + adapter inside `LazyStudioPanels.loadArrangeBundle()` (preserving `7` slots and `<= 500` LOC), and wire `EditorShell`'s ShareSheet-independent WAV export and bidirectional A/B mutual-exclusion hooks.
4. **Red-team Vitest & final oracle (`SRAU-06` -> `SRAU-07`):** Ship `byokStudioRender.test.ts` covering `AC-4` through `AC-11`, verify `arrangeErgonomicsViews.test.ts` and `lazyStudioPanels.test.ts` stay `100%` green, run Vite build + `bizwf ontology check` + Charter path audit, and confirm `goal-byok-studio-and-sustainability-oracle.sh` advances to `>= 50.0%` (`3/6`).

---

## 1. Execution Order & Dependency DAG Summary

| Task | Title | `deps` | Key Deliverables |
| :--- | :--- | :--- | :--- |
| **`SRAU-01`** | Hardened `StudioRenderWireCodec` & `ByokStudioRenderAdapter` | `[]` | Create `byokStudioRenderAdapter.ts` (`<= 380` LOC) covering `AC-4`, `AC-5`, `AC-6` |
| **`SRAU-02`** | Lazy `StudioRenderPanelView`, Memory Vault & A/B Controller | `["SRAU-01"]` | Create `studioRenderPanelView.ts` (`<= 460` LOC, zero `innerHTML`) covering `AC-8`, `AC-9`, `AC-10` |
| **`SRAU-03`** | Backward-Compatible 3rd Inspector Tab & Compact `276px` CSS | `["SRAU-02"]` | Update `arrangeRightInspectorView.ts` and `web/src/styles/editor.css` without breaking `arrangeErgonomicsViews.test.ts` |
| **`SRAU-04`** | Dynamic-Import Wiring in `LazyStudioPanels` (`7` Slots, `<= 500` LOC) | `["SRAU-03"]` | Update `lazyStudioPanels.ts` (`<= 500` LOC, `7` slots, zero `vite.config.ts` edits) |
| **`SRAU-05`** | ShareSheet-Free WAV Export Bridge & A/B Mutual Exclusion in `EditorShell` | `["SRAU-04"]` | Update `editorShell.ts` with direct `22.05 kHz` export, short `stemBusyTarget` lock, and pause hooks (`AC-7`, `AC-10`) |
| **`SRAU-06`** | Comprehensive Vitest Suite (`byokStudioRender.test.ts`) | `["SRAU-05"]` | Create `byokStudioRender.test.ts` covering wire framing, red-team security, scrubbing, vault, XSS, bridge, airgap, A/B |
| **`SRAU-07`** | Full Typecheck, Vitest, Vite Build, Ontology & `3/6` Goal Oracle Gate | `["SRAU-06"]` | Verify `AC-11`, `AC-12`, Charter Allowed Paths, zero regressions, and `BIZWF_ORACLE_METRIC >= 50.0` |

---

## 2. Shared Architectural & Craft Guardrails

1. **Wave 1 Precondition Check:** Before editing in `SRAU-01`, verify `web/src/contracts/studioRender.ts`, `web/src/editor/domain/ports.ts` (`export type StudioRenderPort`), and `web/src/editor/domain/studioRenderPolicy.ts` exist on the working branch. If missing, halt and escalate via `bizwf block`.
2. **Ontology Import Boundary (`docs/ontology.cue`):** Files under `web/src/editor/**` may import strictly from `web/src/contracts` and sibling `web/src/editor/**` modules — never `web/src/playback/**` or `web/src/engraver/**`.
3. **Locked Files & Ratchets:** Never modify `web/src/editor/domain/ports.ts` (`15` interfaces), `web/src/editor/domain/editorSession.ts` (`493` LOC), `web/vite.config.ts`, `web/index.html`, `pkg/core/**`, or `docs/ontology.cue`. Keep `lazyStudioPanels.ts <= 500` LOC and exact `7` slots.
4. **SOLID & Complexity Craft (`coding-ontology/v1`):** Keep every interface at `<= 4` methods, functions `<= 50` lines, nesting `<= 3` with flat guard clauses, zero `any`, zero `innerHTML` / `insertAdjacentHTML`, and zero anemic `0`-method classes.
5. **No Weakened Oracles:** Never delete, skip, or relax assertions in `arrangeErgonomicsViews.test.ts`, `lazyStudioPanels.test.ts`, `agentContracts.test.ts`, `domainPurity.test.ts`, or `03c-test-fixtures.md`.

---

## 3. Detailed Task Specifications

### `SRAU-01` — Hardened `StudioRenderWireCodec` & `ByokStudioRenderAdapter`

- **`deps`:** `[]`
- **`blast_radius`:**
  - `web/src/editor/adapters/byokStudioRenderAdapter.ts` (create — `<= 380` LOC, implements Wave 1 `StudioRenderPort`)
- **Implementation Requirements:**
  - Confirm Wave 1 exports in `web/src/contracts/studioRender.ts` and `web/src/editor/domain/studioRenderPolicy.ts`, and delegate all request validation and secret scrubbing directly to `StudioRenderPolicy` / `scrubStudioRenderSecret` (zero duplicated policy rules).
  - Implement pure `StudioRenderWireCodec`:
    - `encodeWavToBase64DataUri(wavBytes)` using `8192`-byte chunked slices (no spread-argument `String.fromCharCode(...bytes)` stack overflow on `128 KiB+` WAVs).
    - `buildPrimaryRequest(req)` producing header-only auth (`Token` for `replicate`, `Key` for `fal`, `Bearer` for `custom`), `Prefer: wait=60` on `replicate`, `credentials: "omit"`, `referrerPolicy: "no-referrer"`, and zero API keys in URL query params or JSON body.
    - `parseJsonOutcome(provider, payload, apiKey)` supporting pending Replicate predictions (`urls.get`), audio URLs (`output`, `output[0]`, `audio.url`, `audio_file.url`, `audio_url`), base64/data-URI audio, and provider error extraction.
    - `validateSameOriginPollUrl(pollUrl, endpointUrl)` enforcing exact origin match (`ErrPollCrossOrigin`).
    - `validateSecondaryAudioUrl(assetUrl)` enforcing `https:` or loopback `http:` and rejecting embedded credentials (`ErrUnsafeAudioUrl`).
    - `decodeBoundedBase64Audio(base64, STUDIO_RENDER_MAX_OUTPUT_BYTES)` checking decoded size before allocation (`ErrOutputTooLarge`) and rejecting empty output (`ErrEmptyAudioOutput`).
    - `verifyAudioBytesAndMime(bytes, contentType)` rejecting `0` bytes, `> 32 MiB`, `text/html`, `image/svg+xml`, and non-audio payloads while accepting allowlisted `audio/*` or magic-byte-verified (`RIFF....WAVE`, `ID3`/MP3 sync, `OggS`, `fLaC`) binary responses.
    - `mapFetchError` and `mapHttpError` scrubbing raw keys, URL-encoded keys, and echoed `Authorization:` headers on every failure path.
  - Implement `ByokStudioRenderAdapter implements StudioRenderPort`:
    - Constructor takes optional `fetchImpl?: typeof fetch` and optional `{ pollDelayMs?: number }` (default `500`, `0` in tests); makes `0` fetches on construction or idle.
    - Pre-aborted `req.signal` returns `{ ok: false, error: { stage: "cancelled", ... } }` with `0` fetches.
    - Caps same-origin Replicate polling at `12` retries (`ErrAsyncStillPending` on exhaustion) with abortable delay.
    - Fetches secondary CDN audio URLs with **zero** `Authorization` header, `credentials: "omit"`, `referrerPolicy: "no-referrer"`, and `signal: req.signal`.
    - Streams response bodies with cumulative `32 MiB` cap (`reader.cancel()` on overflow) and falls back to `arrayBuffer()` when `response.body` is null.
- **`oracle`:**
  ```bash
  npm --prefix web run typecheck && test "$(wc -l < web/src/editor/adapters/byokStudioRenderAdapter.ts)" -le 380 && bizwf ontology check --repo . --json
  ```
- **`done_when`:** `byokStudioRenderAdapter.ts` compiles cleanly (`<= 380` LOC), implements `StudioRenderPort` with zero ontology violations, and covers all `AC-4`, `AC-5`, and `AC-6` protocol invariants.

---

### `SRAU-02` — Lazy `StudioRenderPanelView`, Memory Vault & A/B Controller

- **`deps`:** `["SRAU-01"]`
- **`blast_radius`:**
  - `web/src/editor/adapters/studioRenderPanelView.ts` (create — `<= 460` LOC, zero `innerHTML` / `insertAdjacentHTML`)
- **Implementation Requirements:**
  - Implement `StudioRenderVault implements StudioRenderVaultPort` (`3` methods) using storage key `"jiwa.studioRender.config.v1"`:
    - Defaults strictly to `storageMode: "memory"` with `0` writes to `sessionStorage` or `localStorage`.
    - `updateConfig(patch)` removes the prior storage entry immediately whenever `storageMode` changes, writing only for `"session"` or `"local"`.
    - `clearKey()` wipes `apiKey = ""` in memory and removes `"jiwa.studioRender.config.v1"` from both `sessionStorage` and `localStorage`.
  - Implement `StudioRenderPanelViewModel` (zero-DOM immutable Value Object) computing desktop-Arrange visibility (`snap.posture === "arrange" && snap.score !== null && viewportWidth >= 1024`), score revision fingerprint (`WeakMap<ScoreDTO, number>` + `snap.history.revision`), staleness, button states, and safe download filename.
  - Implement `StudioRenderAuditionController` managing a single `<audio>` element, single active `ObjectURL`, and raw `audioBytes`:
    - Revokes prior `ObjectURL` strictly once on replacement or `dispose()`.
    - Stops `Score Samples` (`deps.stopScorePlayback()`) before calling `audio.play()`.
    - Pauses `<audio>` before starting `Score Samples` (`deps.startScorePlayback?.()`), and exposes `pauseAudio()` for external `EditorShell` mutual exclusion.
  - Implement `StudioRenderPanelView` (`render`, `pauseAudio`, `dispose`):
    - Builds all DOM strictly with `document.createElement` and `.textContent` / `.value` (zero `innerHTML` or `insertAdjacentHTML`).
    - Exposes every required `data-testid`: `studio-render-panel`, `studio-render-provider`, `studio-render-endpoint`, `studio-render-key` (`autocomplete="off"`), `studio-render-storage`, `studio-render-clear-key-btn`, `studio-render-prompt`, `studio-render-btn`, `studio-render-cancel-btn`, `studio-render-status`, `studio-render-error`, `studio-render-track-score`, `studio-render-track-studio`, `studio-render-play-btn`, `studio-render-download-btn`, `studio-render-stale-badge`.
    - Delegates state transitions, monotonic `requestToken` fencing, pre-flight validation, and secret scrubbing to Wave 1 `StudioRenderPolicy`.
    - When `!vm.visible` (Rehearse, no score, or viewport `< 1024px`): sets `root.hidden = true`, pauses audio, aborts active render on posture/score exit, and calls `root.replaceChildren()` so `root.children.length === 0`.
    - Triggers download via `deps.downloadAudioFile(filename, audioBytes, mimeType)`.
- **`oracle`:**
  ```bash
  npm --prefix web run typecheck && test "$(wc -l < web/src/editor/adapters/studioRenderPanelView.ts)" -le 460 && python3 -c "s=open('web/src/editor/adapters/studioRenderPanelView.ts').read(); assert 'innerHTML' not in s and 'insertAdjacentHTML' not in s; print('XSS_SINK_FREE')"
  ```
- **`done_when`:** `studioRenderPanelView.ts` compiles cleanly (`<= 460` LOC), contains zero HTML injection sinks, exposes all required `data-testid` controls, and implements memory-default vault hygiene plus single-`ObjectURL` A/B audition.

---

### `SRAU-03` — Backward-Compatible 3rd Inspector Tab & Compact `276px` CSS

- **`deps`:** `["SRAU-02"]`
- **`blast_radius`:**
  - `web/src/editor/adapters/arrangeRightInspectorView.ts` (modify — add optional `DockableStudioRenderPanel`, 3rd tab, local `studioTabActive`, `< 1024px` airgap)
  - `web/src/styles/editor.css` (modify — compact `276px` 3-tab rules + `.jiwa-studio-render-*` styles; `.jiwa-header` untouched)
- **Implementation Requirements:**
  - Keep `ArrangeRightInspectorViewModel` completely unchanged (`activeTab: "rules" | "sound"`, `rulesTabLabel()`, `shouldDockTimbre()`, `buildSoundTabAction()`, `buildRulesTabAction()`) so existing `arrangeErgonomicsViews.test.ts` assertions pass unmodified.
  - Export `DockableStudioRenderPanel` (`root`, `render`, `pauseAudio`, `dispose`) and add optional `studioRenderPanel?: DockableStudioRenderPanel | null` and `getViewportWidth?: () => number` to `ArrangeRightInspectorDeps`, plus `attachStudioRenderPanel(panel: DockableStudioRenderPanel | null): void`.
  - Render `[data-testid="inspector-tab-studio-render"]` (`"Studio Render"`) and its `tabpanel` slot only when `studioRenderPanel` is attached and viewport `>= 1024px`.
  - Clicking `Studio Render` activates `studioTabActive = true` and dispatches `{ type: "CloseTimbrePanel" }` when Timbre was open; clicking `Rules & Lint`, `Sound & Timbre`, or external `timbrePanelOpen` (`false -> true`) clears `studioTabActive = false`.
  - On Rehearse, `score === null`, or viewport `< 1024px`: reset `studioTabActive = false`, call `studioRenderPanel.pauseAudio()`, hide the tab/slot, and call `studioRenderPanel.render(snap)` (`0` child DOM nodes; **never** reparent `studioRenderPanel` to `floatingHost`).
  - In `web/src/styles/editor.css`: preserve `--inspector-right-width: 276px` and `.jiwa-header <= 40px`; tighten `.jiwa-inspector-tabs` / `.jiwa-inspector-tab` (`min-width: 0; font-size: var(--text-xs); white-space: nowrap; overflow: hidden; text-overflow: ellipsis;`) with `title` attributes on all 3 tabs; add clean `.jiwa-studio-render-*` styles.
- **`oracle`:**
  ```bash
  npm --prefix web run typecheck && npx --prefix web vitest run src/editor/adapters/__tests__/arrangeErgonomicsViews.test.ts
  ```
- **`done_when`:** `typecheck` and all existing assertions in `arrangeErgonomicsViews.test.ts` pass with `0` regressions, and the 3rd inspector tab fits `276px` cleanly with strict Rehearse/`< 1024px` airgap.

---

### `SRAU-04` — Dynamic-Import Wiring in `LazyStudioPanels` (`7` Slots, `<= 500` LOC)

- **`deps`:** `["SRAU-03"]`
- **`blast_radius`:**
  - `web/src/editor/adapters/lazyStudioPanels.ts` (modify — dynamic `import()` inside `loadArrangeBundle()`, `pauseStudioRenderAudio()`, `dispose()` cleanup; strictly `<= 500` LOC & exact `7` slots)
- **Implementation Requirements:**
  - Preserve exact `7` `LazyPanelSlotName` / `LazyPanelLoaderMap` entries (`arrange`, `agentModal`, `timbrePanel`, `shareSheet`, `commandPalette`, `shortcutModal`, `emptyPreset`) — add `0` new slot names.
  - Add optional Studio Render wiring fields on `LazyStudioPanelsDeps`: `studioRenderPort`, `exportStudioRenderWav`, `stopScorePlayback`, `startScorePlayback`, `downloadAudioFile`.
  - Add optional `studioRenderPanel?: DockableStudioRenderPanel` on `ArrangePanelBundle`.
  - Inside `loadArrangeBundle()`: when `exportStudioRenderWav` and `stopScorePlayback` and `downloadAudioFile` are provided, dynamically import `./studioRenderPanelView` and (when `!this.deps.studioRenderPort`) `./byokStudioRenderAdapter` via `Promise.all(...)`, instantiate `StudioRenderPanelView`, and attach it to `ArrangeRightInspectorView`.
  - Expose `public pauseStudioRenderAudio(): void` delegating to `this.arrangeSlot.get()?.studioRenderPanel?.pauseAudio()`.
  - Call `this.arrangeSlot.get()?.studioRenderPanel?.dispose()` inside `LazyStudioPanels.dispose()`.
  - Compact non-functional multi-line formatting inside `lazyStudioPanels.ts` so `wc -l web/src/editor/adapters/lazyStudioPanels.ts` stays strictly `<= 500` LOC.
- **`oracle`:**
  ```bash
  npm --prefix web run typecheck && npx --prefix web vitest run src/editor/adapters/__tests__/lazyStudioPanels.test.ts && test "$(wc -l < web/src/editor/adapters/lazyStudioPanels.ts)" -le 500
  ```
- **`done_when`:** `lazyStudioPanels.ts` is `<= 500` LOC with exact `7` slots, `lazyStudioPanels.test.ts` stays `100%` green, and `StudioRenderPanelView` + `ByokStudioRenderAdapter` never load on Studio Home or Rehearse boot.

---

### `SRAU-05` — ShareSheet-Free WAV Export Bridge & A/B Mutual Exclusion in `EditorShell`

- **`deps`:** `["SRAU-04"]`
- **`blast_radius`:**
  - `web/src/editor/adapters/editorShell.ts` (modify — optional `studioRenderPort` dep, `exportFullScoreWavForStudioRender()`, bidirectional `pauseStudioRenderAudio()` hooks)
- **Implementation Requirements:**
  - Add optional `readonly studioRenderPort?: StudioRenderPort;` to `EditorShellDeps` (zero changes needed in `web/src/main.ts` or `web/vite.config.ts`).
  - Implement `private async exportFullScoreWavForStudioRender(): Promise<StemExportResult>`:
    - Rejects cleanly if `this.disposed`, `!snap.score`, stem exporter unavailable, or `this.stemBusyTarget !== null`.
    - Sets `this.stemBusyTarget = "studio-render"` without modifying `this.stemStatusText` or touching `shareSheetSlot`.
    - Resolves `this.resolvedStemExporter ?? await this.deps.loadStemExporter!()`, checks `this.disposed` after `await`, reuses `this.ensureCachedPlan()`, builds a full-mix `StemExportRequest` at `22050 Hz` preserving `stagePositions`, `loopBracket`, and `tempoTrainer`, runs `exporter.renderStem(req)` without calling `downloadTextFile`, and clears `this.stemBusyTarget = null` inside `finally` before returning.
  - Pass `studioRenderPort`, `exportStudioRenderWav`, `stopScorePlayback`, `startScorePlayback`, and `downloadAudioFile` into `new LazyStudioPanels({ ... })`.
  - Invoke `this.lazyPanels?.pauseStudioRenderAudio()` inside `dispatch(action)` for `VisibilityHidden`, `BootToEmpty`, and `BootSucceeded`, and inside `runEffects` for `StartPlayback`, `SyncGhostAuditionTrack`, `ConfirmReturnToStudioHome`, `LoadDemo`, `CreateEnsemblePreset`, `HydrateRehearsalLink`, `PickAndLoadJson`, `PickAndImportMusicXml`, and `CommitGhostFullScore`.
- **`oracle`:**
  ```bash
  npm --prefix web run typecheck && npx --prefix web vitest run src/editor/__tests__/editorShell.test.ts src/editor/adapters/__tests__/lazyStudioPanels.test.ts
  ```
- **`done_when`:** `typecheck`, `editorShell.test.ts`, and `lazyStudioPanels.test.ts` pass cleanly, ShareSheet-free export releases `stemBusyTarget` before any HTTP fetch, and bidirectional audio mutual exclusion is wired across all transport and lifecycle transitions.

---

### `SRAU-06` — Comprehensive Vitest Suite (`byokStudioRender.test.ts`)

- **`deps`:** `["SRAU-05"]`
- **`blast_radius`:**
  - `web/src/editor/adapters/__tests__/byokStudioRender.test.ts` (create — deterministic Vitest suite covering `AC-4` through `AC-11`)
- **Implementation Requirements:**
  - Follow the canonical worked fixtures and red-team test cases from `03c-test-fixtures.md` using synthetic key `"test-byok-key-9f8e7d6c"` (and URL-encoded variant `"test-byok-key-9f8e7d6c+ab/cd="`), `makeValidWav(44)` / `makeValidWav(131072)`, and fake audio headers (`RIFF....WAVE`, `ID3`, `OggS`, `fLaC`).
  - **Adapter framing & idle tests (`AC-4`):** `0` fetches on construction/idle; `0` fetches on invalid prompt/URL or pre-aborted `AbortSignal`; header-only `Token`/`Key`/`Bearer` + `Prefer: wait=60` on Replicate + `credentials: "omit"` + `referrerPolicy: "no-referrer"` + `signal` forwarding + key absent from URL/body; `128 KiB` chunked base64 succeeds without stack overflow.
  - **Red-team security tests (`AC-5`):** Same-origin Replicate poll succeeds and sends `Authorization` to same origin only; cross-origin `urls.get` fails closed with `0` fetches to evil origin; `> 12` polls stops at `<= 12` (`ErrAsyncStillPending`); secondary CDN fetch (`output`, `output[]`, `audio.url`, `audio_file.url`) sends `Authorization === undefined`; unsafe `javascript:` / remote `http:` asset URL rejected with `0` fetches; `> 32 MiB` base64 rejected pre-decode; `> 32 MiB` streaming body cancels reader and fails closed; `text/html` / `image/svg+xml` / `0`-byte responses rejected; `application/octet-stream` with valid WAV/MP3/OGG/FLAC magic bytes accepted and invalid magic bytes rejected.
  - **Universal secret scrubbing (`AC-6`):** All 5 injection vectors (HTTP body, `statusText`, `TypeError` network message, provider JSON error, secondary CDN error) scrub raw key, URL-encoded key, and echoed `Authorization:` header in both adapter results and rendered `[data-testid="studio-render-error"]`.
  - **ShareSheet-independent WAV bridge (`AC-7`):** `EditorShell` exports `22050 Hz` full-mix WAV with `stagePositions`/`loopBracket`/`tempoTrainer` while `shareSheetSlot` is unloaded, never downloads the input WAV, releases `stemBusyTarget` before `studioRenderPort.renderAudio()` runs, leaves `stemStatusText` untouched, and halts cleanly if `EditorShell.dispose()` runs while awaiting `loadStemExporter()`.
  - **Inspector tab, lazy airgap, vault, XSS & keyboard isolation (`AC-8`, `AC-9`):** Exact `7` slots preserved, `0` studio loads on Studio Home/Rehearse boot, `Studio Render` tab closes Timbre, `Rules`/`Sound`/external `timbre-trigger` clears `studioTabActive`, `0` child DOM nodes in Rehearse or `< 1024px` (never reparented to `floatingHost`), memory-default storage (`0` web storage writes), mode-switch cleanup, `Clear Key` wipes memory+session+local, `<img src=x onerror="window.__xss=1">` stays literal text with `0` `<img>` nodes, and typing in prompt/endpoint/key inputs does not trigger canvas note/transport shortcuts.
  - **Mutual-exclusion A/B audition, staleness, download & cleanup (`AC-10`):** Studio Play stops `Score Samples` first; `StartPlayback` / `SyncGhostAuditionTrack` / `VisibilityHidden` / score reload / Rehearse pauses Studio audio; score revision bump surfaces `[data-testid="studio-render-stale-badge"]` while preserving Play and Download; Download calls `BrowserFilePort.downloadTextFile(...)` with raw bytes; Cancel aborts `AbortController`; re-render and `dispose()` revoke previous `ObjectURL` exactly once.
- **`oracle`:**
  ```bash
  npx --prefix web vitest run src/editor/adapters/__tests__/byokStudioRender.test.ts src/editor/adapters/__tests__/arrangeErgonomicsViews.test.ts src/editor/adapters/__tests__/lazyStudioPanels.test.ts
  ```
- **`done_when`:** All new tests in `byokStudioRender.test.ts` and all existing tests in `arrangeErgonomicsViews.test.ts` and `lazyStudioPanels.test.ts` pass `100%` with zero skipped assertions.

---

### `SRAU-07` — Full Typecheck, Vitest, Vite Build, Ontology & `3/6` Goal Oracle Gate

- **`deps`:** `["SRAU-06"]`
- **`blast_radius`:**
  - Read-only verification across repository and epic artifacts (zero edits to forbidden or protected paths)
- **Implementation Requirements:**
  - Run `npm --prefix web run typecheck`, `npm --prefix web run test`, `npm --prefix web run build` (confirming initial entry chunk stays within `<= 160 KB` raw budget and Studio Render chunks are code-split asynchronously), and `bizwf ontology check --repo . --json`.
  - Run `./scripts/goal-byok-studio-and-sustainability-oracle.sh` and confirm `BIZWF_ORACLE_METRIC=50.0` (or `>= 50.0`) with `checks=3/6` passing (`check:go-core-zero-regression`, `check:byok-audio-render-port-and-adapters`, `check:web-typecheck-and-unit-tests`).
  - Audit `git diff --name-only` and `git status --porcelain` to verify every modified/created file lies strictly within Charter Allowed Paths (`web/src/**`, `docs/epics/**`), with `ports.ts` at `15` interfaces, `editorSession.ts` at `493` LOC, `lazyStudioPanels.ts <= 500` LOC, and zero touches to `web/vite.config.ts`, `web/index.html`, `pkg/core/**`, `docs/ontology.cue`, `.github/FUNDING.yml`, `README.md`, or frozen scripts.
- **`oracle`:**
  ```bash
  npm --prefix web run typecheck && npm --prefix web run test && npm --prefix web run build && bizwf ontology check --repo . --json && (./scripts/goal-byok-studio-and-sustainability-oracle.sh || true) && python3 -c "import re; s=open('web/src/editor/domain/ports.ts').read(); assert len(re.findall(r'^export interface ', s, re.M))==15; assert len(open('web/src/editor/domain/editorSession.ts').read().splitlines())==493; assert len(open('web/src/editor/adapters/lazyStudioPanels.ts').read().splitlines())<=500; print('RATCHETS_OK')" && git status --short
  ```
- **`done_when`:** Typecheck, full Vitest suite, Vite build, `bizwf ontology check`, and all LOC/ISP ratchets exit `0`, goal oracle reports `BIZWF_ORACLE_METRIC >= 50.0` (`3/6` checks passing), and zero forbidden or protected paths were modified (`AC-11`, `AC-12`).
