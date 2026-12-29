# 01. Destination Document — `offline-wav-stem-export`

> **Epic:** `offline-wav-stem-export` (`jiwa` — Goal `free-choral-wedge`, `.bizwf/goals/free-choral-wedge/charter.md`, Vertical Epic 4 — Final Epic)  
> **Workflow Track:** `--type swe` (multi-domain client-side offline WAV stem synthesis in pure `web/src/playback/core/`, binary download port extension in `web/src/editor/domain/ports.ts` + `BrowserFileAdapter`, Share Sheet stem slot wiring in `EditorShell` + `ShareSheetView`, and unit + Playwright E2E verification)  
> **Classification:** `dev_needed: true` | `fe_needed: true` | `state_diagram_needed: false`

- **Goal:** `free-choral-wedge` (`.bizwf/goals/free-choral-wedge/charter.md`)
- **Rationale:** 9 of 11 checks in `./scripts/goal-rehearsal-ux-oracle.sh` already pass (`81.82%`). The only two remaining checks are `check:stem-exporter-contracts` and `check:e2e-offline-wav-stem-export`. `ShareSheetView` (`web/src/editor/adapters/shareSheetView.ts`) and `editor.css` already scaffold the hidden Epic 4 audio stem slot (`export-stem-full`, `export-stem-part-<slug>`, `stem-export-status`); implementing the pure RIFF/WAVE PCM16 stem exporter under `web/src/playback/core/` and wiring it into `EditorShell`, `BrowserFileAdapter`, and `ShareSheetView` completes the remaining 2 checks and brings the goal to **11/11 (100.00%)**.

## Target Paths

- `web/src/playback/core/stemExporter.ts`
- `web/src/playback/index.ts`
- `web/src/playback/core/__tests__/stemExporter.test.ts`
- `web/src/editor/domain/ports.ts`
- `web/src/editor/adapters/browserFileAdapter.ts`
- `web/src/editor/adapters/editorShell.ts`
- `web/src/editor/adapters/shareSheetView.ts`
- `web/src/editor/__tests__/fakes.ts`
- `web/src/editor/__tests__/editorShell.test.ts`
- `web/e2e/ac30-offline-wav-stem-export.spec.ts`
- `docs/epics/offline-wav-stem-export/**`

## Verification Criteria

- `web/src/playback/core/stemExporter.ts` implements a pure deterministic PCM16 RIFF/WAVE encoder (`encodeWav16`) and multi-mode stem renderer (`renderStemWav` supporting `full`, `spotlight`, `hard-solo`, and `missing-one` modes, `LoopWindow` slicing, `TempoTrainerState` rate scaling, `PartMixPolicy` gains, `StagePositionVO` stereo panning, and `TimbreProfileVO` shaping) staying `<= 500 LOC` with zero browser/WebAudio globals (`web/src/playback/core/__tests__/purity.test.ts` passes).
- `web/src/playback/core/__tests__/stemExporter.test.ts` verifies valid RIFF/WAVE PCM16 headers (`fmt=1`, `bits=16`), audible non-silent RMS (`> 0.003`), loop-window duration bounds, tempo-scaled duration, `full` vs `spotlight` vs `hard-solo` separation (including Soprano vs Bass `diffRms > 0.005`), empty/rest-only safety (zero `NaN`), and 8-voice SSAATTBB divisi part isolation (`S1` vs `S2`, `T1` vs `T2`).
- `web/src/editor/domain/ports.ts` preserves the `15` exported interfaces (`<= 4` methods each) static invariant in `web/src/editor/domain/__tests__/valueObjects.test.ts` while providing binary WAV download capability via `BrowserFileAdapter` and `EditorShell`.
- `EditorShell` enables `ShareSheetView`'s audio stem slot (`export-stem-full`, `export-stem-part-<slug>`, `stem-export-status`), compiles `PlaybackPlan` on demand if `cachedPlan` is `null`, honors the active rehearsal loop bracket (e.g., Bars 1–2), tempo rate (`rateBps`), and stage positions, prevents concurrent duplicate renders while busy, and triggers offline `.wav` blob downloads with zero external network requests.
- `npm --prefix web run typecheck`, `npm --prefix web run test`, and `go test -race -count=1 ./pkg/core/...` all pass with zero regressions.
- Playwright E2E test `web/e2e/ac30-offline-wav-stem-export.spec.ts` and `./scripts/goal-rehearsal-ux-oracle.sh` pass all **11/11 checks** (`BIZWF_ORACLE_METRIC=100.00`, `threshold_ok=True`), including `check:stem-exporter-contracts` and `check:e2e-offline-wav-stem-export`.

## Charter Path Guardrails (Hard Proof Gate)

- **Allowed Paths:** `pkg/core/score/**`, `cmd/**`, `web/index.html`, `web/src/**`, `web/public/fonts/**`, `web/e2e/**`, `docs/epics/**`
- **Forbidden Paths:** `scripts/goal-rehearsal-ux-oracle.sh`, `scripts/goal-verify.sh`, `testdata/corpus/**`, `docs/ontology.cue`
- **Protected Paths:** `.bizwf/goals/**`, `docs/ontology.cue`, `.github/workflows/**`, `Makefile`, `go.mod`, `go.sum`, `scripts/goal-rehearsal-ux-oracle.sh`, `scripts/goal-verify.sh`
- Any file outside Allowed Paths or matching Forbidden/Protected Paths fails post-epic proof verification.

---

## Essential Problem & Outcome

### The Problem
Choir directors and singers can now rehearse 4-part SATB and 8-part SSAATTBB scores in-browser and share per-part `#s=` links from `[data-testid="share-sheet"]`, but they cannot export offline `.wav` practice tracks for singers who rehearse without a live browser session (e.g., WhatsApp voice-part audio packs on commutes):
1. **No Offline WAV Synthesizer or Encoder:** `web/src/playback/` only renders audio in real time through `WebAudioPlayer` (`AudioContext` + `SynthFallbackVoiceAdapter` / `HybridSampleVoiceAdapter`). There is no pure deterministic RIFF/WAVE PCM16 encoder (`encodeWav16`) or offline multi-mode stem synthesizer (`renderStemWav`) under `web/src/playback/core/`.
2. **Dormant Share Sheet Audio Slot:** `ShareSheetView` already scaffolds `ShareSheetStemExportSlot` (`[data-testid="export-stem-full"]`, `[data-testid="export-stem-part-<slug>"]`, `[data-testid="stem-export-status"]`), but `EditorShell.mount()` instantiates `new ShareSheetView({ dispatch })` without passing a `stemExportSlot`, so the entire Practice Audio section remains `hidden`.
3. **Text-Only Download Port:** `BrowserFilePort` (`web/src/editor/domain/ports.ts`) currently only exposes `downloadTextFile(filename: string, content: string, mimeType: string)` and is capped at 4 methods by a strict static ISP invariant (`15` exported interfaces, `<= 4` methods each), leaving no binary `Uint8Array` WAV download path yet.

### Target Outcome & Measurable Exit Criteria
Deliver a **pure, deterministic, zero-network client-side Offline WAV Stem Exporter** in `web/src/playback/core/stemExporter.ts`, wired through `BrowserFileAdapter`, `EditorShell`, and `ShareSheetView`, advancing `./scripts/goal-rehearsal-ux-oracle.sh` from `9/11` (81.82%) to **`11/11` (100.00%)** with zero regressions across Go core, WASM, or existing web unit/E2E suites.

- **Measurable Exit Criteria:**
  1. **Pure Deterministic WAV Engine (`web/src/playback/core/stemExporter.ts`):** Exports `encodeWav16`, `renderStemWav`, and a `StemExportPort` contract (re-exported via `web/src/playback/index.ts`). Reuses `PartProfileResolver`, `PartMixPolicy`, `StagePositionVO`, `LoopWindow`, `TempoTrainerState`, and `TimbreProfileVO` (`resolveSynthTimbreRecipe`, `computeAdsrTimings`, `computeVibratoParams`, `computeWarmthDetune`, `computeBrightnessFilter`, `interpolateVowelFormants`) to render stereo 16-bit PCM RIFF/WAVE bytes (22050 Hz default, peak-normalized `<= 0.95`) in `full`, `spotlight`, `hard-solo`, and `missing-one` modes. Stays `<= 500 LOC` and passes `purity.test.ts`.
  2. **ISP-Safe Binary Download Path (`ports.ts`, `browserFileAdapter.ts`):** Supports downloading binary `Uint8Array` WAV payloads without adding a 16th `export interface` or a 5th method to `BrowserFilePort` (preserving `valueObjects.test.ts:453`).
  3. **Live Share Sheet Wiring (`editorShell.ts`, `shareSheetView.ts`):** `EditorShell` activates `ShareSheetStemExportSlot`, lazily compiles `PlaybackPlan` when `cachedPlan === null`, exports Full Mix (`mode: "full"`) on `[data-testid="export-stem-full"]` and Isolated Solo (`mode: "hard-solo"`, `focusedPartId: partId`) on `[data-testid="export-stem-part-<slug>"]`, honors active `loopBracket`, `tempoTrainer.rateBps`, and `stagePositions`, guards against concurrent renders with `busyTarget` + `stem-export-status` feedback, and produces deterministic filenames (e.g., `<slug>-full.wav`, `<slug>-soprano.wav`, `<slug>-t2.wav`).
  4. **Deterministic Verification:** Green `go test -race -count=1 ./pkg/core/...`, `npm --prefix web run typecheck`, `npm --prefix web run test` (including `stemExporter.test.ts`, `purity.test.ts`, `valueObjects.test.ts`, `editorShell.test.ts`), `web/e2e/ac30-offline-wav-stem-export.spec.ts`, and `11/11` (`100.00%`) in `./scripts/goal-rehearsal-ux-oracle.sh`.

---

## Falsification & Scope (`dev_needed`)

### Classification Rationale
- **`--type swe`**: Spans two distinct web domains (`web/src/playback/core/` pure DSP/RIFF synthesis + `web/src/editor/` port/adapter/UI wiring) plus dedicated unit and Playwright download verification.
- **`dev_needed: true` | `fe_needed: true`**: Production TypeScript DSP/WAV synthesis, browser Blob download adapter, Share Sheet UI slot activation, and Playwright E2E download inspection.
- **`state_diagram_needed: false`**: Deliberate opt-out. Offline WAV export is a pure functional render (`PlaybackPlan + StemExportRequest -> Uint8Array`) behind a simple `idle`/`busy` guard on `ShareSheetStemExportSlot` — no multi-stage lifecycle, workflow state machine, or approval gate.

### Anti-Agreement Challenges & Zero-Code Falsification Findings
A zero-code audit of `web/src/playback/core/{timbrePresets,mixAndStage,tempoAndLoop}.ts`, `web/src/playback/core/__tests__/purity.test.ts`, `web/src/editor/domain/ports.ts`, `web/src/editor/domain/__tests__/valueObjects.test.ts`, `web/src/editor/adapters/{browserFileAdapter,editorShell,shareSheetView}.ts`, and `scripts/goal-rehearsal-ux-oracle.sh` surfaced **seven concrete traps** that must be handled explicitly in design and implementation:

1. **Static ISP Gate on `web/src/editor/domain/ports.ts` (`valueObjects.test.ts:453`):**
   - *Empirical finding:* `valueObjects.test.ts` statically regex-scans `ports.ts` and asserts `expect(ifaceBlocks.length).toBe(15)` and `<= 4` methods per `export interface`. `BrowserFilePort` already has 4 methods (`downloadTextFile`, `pickBinaryFile`, `copyToClipboard`, `setDirtyUnloadGuard`). Adding a 5th method or a 16th `export interface` will fail `npm --prefix web run test`.
   - *Decision:* Preserve 15 interfaces and 4 methods on `BrowserFilePort` by widening `downloadTextFile(filename: string, content: string | Uint8Array, mimeType: string): void` (or exporting a `type BinaryFileDownloadPort` alias, mirroring `TimbreStoragePort` at `ports.ts:112`). In `BrowserFileAdapter`, copy `Uint8Array` via `new Uint8Array(content)` before `new Blob([...], { type: mimeType })` to satisfy strict TS `BlobPart` typing (`ArrayBuffer` vs `SharedArrayBuffer`).
2. **`playback/core/purity.test.ts` Identifier & LOC Trap (`purity.test.ts:7-59`):**
   - *Empirical finding:* `purity.test.ts` enforces `<= 500 LOC` per file in `web/src/playback/core/*.ts` and bans regex `/(?<!["'])\bwindow\b(?!["'])/` (alongside `document`, `AudioContext`, `performance`, `setTimeout`, `ScoreDTO`, `editor`, `engraver`). Naming any local variable `window` (e.g., `const window = LoopWindow.fromBracket(...)`) will fail the purity test!
   - *Decision:* Name loop-slice variables `loopWin` / `sliceRange` (never `window`), keep `stemExporter.ts` strictly `<= 500 LOC` (target ~260–340 LOC), and zero browser/DOM/WebAudio globals.
3. **Lazy `cachedPlan === null` Before First Play (`editorShell.ts:535` + Oracle Check 11):**
   - *Empirical finding:* In `EditorShell`, `this.cachedPlan` is only populated when `StartPlayback` runs. Oracle Check 11 opens `Abide With Me`, sets a 2-bar loop (`Bars 1–2`), and immediately clicks `[data-testid="export-stem-full"]` without ever pressing Play.
   - *Decision:* `EditorShell`'s stem export handler must compile on demand (`if (!this.cachedPlan) { this.recordCoreCall(); this.cachedPlan = this.deps.coreQuery.compilePlayback(); }`) whenever `this.cachedPlan` is `null` and a score is loaded.
4. **Per-Part Share Sheet Buttons Must Use `"hard-solo"`, Not `"spotlight"` (Oracle Check 11):**
   - *Empirical finding:* Check 11 downloads `export-stem-part-soprano` and `export-stem-part-bass` and asserts `diffRms > 0.005` to prove real per-part isolation. While `renderStemWav` must support all 4 `MixMode`s (`full`, `spotlight`, `hard-solo`, `missing-one`), Share Sheet's per-part download buttons must invoke `mode: "hard-solo"` with `focusedPartId: partId` and `mutedPartIds: []`, and `export-stem-full` must invoke `mode: "full"` with `focusedPartId: null` and `mutedPartIds: []` so previously muted rehearsal parts never silently produce a blank Full Mix WAV.
5. **Loop-Window Event Boundary Slicing & Rest-Only Safety (`LoopWindow` + `TempoTrainerState`):**
   - *Empirical finding:* `TimedEvent.startSec` and `durationSec` are in canonical (100% tempo) song time. Events may overlap loop boundaries or a selected voice may contain only rests in a short loop.
   - *Decision:* Slice against `[loopWin.startSec, loopWin.endSec]` (or `[0, plan.totalDurationSec]` when `loopBracket === null`), clip overlapping event durations cleanly to the window, scale onset and duration by `1 / tempo.rateMultiplier()`, append a bounded release tail (e.g., `min(0.45, maxReleaseSec)` so a 2-bar 96 BPM loop renders ~5.3s, well inside Check 11's `1.0s < durationSec < 20.0s`), and peak-normalize safely (`maxAbs > 1e-6 ? 0.92 / maxAbs : 1.0`) so silent/rest-only stems never emit `NaN`.
6. **Headless Chromium Blob Download Reliability & Sequential Clicks (`browserFileAdapter.ts:26`):**
   - *Empirical finding:* Check 11 triggers three consecutive downloads (`full`, `soprano`, `bass`) back-to-back. Revoking an `ObjectURL` synchronously on the same tick as `a.click()` can race Chromium's download handoff for larger binary blobs, while failing to clear `busyTarget` before the next click would drop the subsequent download.
   - *Decision:* Clear `busyTarget` and re-render `ShareSheetView` immediately after triggering the download (so back-to-back clicks succeed deterministically), and defer `URL.revokeObjectURL(url)` slightly (e.g., `setTimeout(() => URL.revokeObjectURL(url), 1000)` when `typeof setTimeout === "function"`).
7. **Deterministic Pure DSP Without WebAudio `OfflineAudioContext`:**
   - *Empirical finding:* Using browser `OfflineAudioContext` would fail `purity.test.ts` (bans `AudioContext` in `playback/core/`), cannot run in Node/Vitest without heavy mocks, and varies across Chromium audio backends.
   - *Decision:* Synthesize directly into stereo `Float32Array` buffers in `web/src/playback/core/stemExporter.ts` at 22050 Hz (configurable, default 22050 Hz -> ~485 KB for a 5.5s stereo WAV, renders in <60ms in V8) using dual detuned oscillators (`osc1`/`osc2`), 1-pole brightness LPF + 2-pole formant resonance shaping from `TimbreProfileVO` & `getFormantBankSpec`, ADSR envelope, vibrato LFO, and constant-power stereo panning from `StagePositionVO`. 100% bit-deterministic in both Node/Vitest and headless Chromium.

### Explicit In-Scope vs. Out-of-Scope Boundaries
- **In Scope:** Pure RIFF/WAVE PCM16 encoder (`encodeWav16`) and deterministic multi-mode stem synthesizer (`renderStemWav`, `StemExportPort`) in `web/src/playback/core/stemExporter.ts`, public re-exports in `web/src/playback/index.ts`, ISP-compliant binary download support in `ports.ts` + `BrowserFileAdapter`, `EditorShell` + `ShareSheetView` audio stem slot wiring, comprehensive unit tests (`stemExporter.test.ts`, `editorShell.test.ts`), and Playwright E2E spec `web/e2e/ac30-offline-wav-stem-export.spec.ts`.
- **Explicitly Out of Scope:**
  - MP3/OGG/AAC compressed encoding or server-side audio rendering (strictly client-side offline PCM16 WAV).
  - Sample-layer (MP3/WAV asset) offline decoding via `AudioContext.decodeAudioData` (pure deterministic DSP synthesis guarantees offline headless parity and zero network/decoder dependency).
  - Any changes to `pkg/core/**`, `cmd/**`, `web/index.html`, or forbidden/protected paths.

---

## Nominated Research Council Experts

```yaml
nominated_personas:
  - pure-dsp-and-wav-encoding-architect      # Deterministic PCM16 RIFF/WAVE encoding, dual-oscillator/formant/ADSR synthesis, peak normalization, loop slicing, <=500 LOC purity.test.ts compliance
  - editor-ports-and-sharesheet-integrator   # ISP-safe BrowserFilePort binary download (15 interfaces / <=4 methods), lazy PlaybackPlan compilation, ShareSheetStemExportSlot busy/status lifecycle
  - playwright-download-and-oracle-guardian  # Headless Chromium binary Blob download determinism, AC-30 E2E WAV waveform isolation assertions, 11/11 goal-rehearsal-ux-oracle.sh verification
```
