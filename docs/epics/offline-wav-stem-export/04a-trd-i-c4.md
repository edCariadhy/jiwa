# 04a. TRD I — C4 System Architecture & Cross-Domain Contracts (`offline-wav-stem-export`)

> **Epic:** `offline-wav-stem-export` (`jiwa` — Goal `free-choral-wedge`, Vertical Epic 4 — Final Epic)  
> **Upstream Gates:** `01-destination-document.md` (`approved_by: human`), `02b-epic-prd.md` (`approved_by: goal-charter:free-choral-wedge`), `docs/ontology.cue`, `AGENTS.md`  
> **Owner:** `software-principal` | **Classification:** `dev_needed: true`, `fe_needed: false` *(complete Share Sheet slot, busy-state, and mobile fit spec frozen in `02b`)*, `state_diagram_needed: false`  
> **Bounded Domains:** `domains: [web-playback-stem-exporter, web-editor-stem-export-ui]`  
> **Execution Waves:** `domain_waves: [web-playback-stem-exporter:1, web-editor-stem-export-ui:2]`  
> **Architecture Standard Amendment (`04b`):** **Not required** — 100% compliant with `AGENTS.md` and frozen `docs/ontology.cue` (see Section 8).

---

## In Three Sentences

Singers and choir directors can rehearse four-part and eight-part scores offline in the browser, yet they cannot download standalone audio tracks for commuting singers. This architecture adds a pure, deterministic stereo PCM16 RIFF/WAVE stem synthesizer in Wave 1 and wires it through the shared playback contracts and app composition root into the Share Sheet and binary file adapter in Wave 2. All work stays strictly client-side inside `web/src/` and `web/e2e/`, keeping `docs/ontology.cue`, Go core, Verovio, and the `15`-interface ports ratchet completely intact.

## At-a-Glance Snapshot

| Dimension | Architectural Decision |
| :--- | :--- |
| **Bounded Domains & Waves** | Ordered waves: `web-playback-stem-exporter` (Wave 1), then `web-editor-stem-export-ui` (Wave 2) |
| **Ontology Compliance** | Zero edits to `docs/ontology.cue` (`182` files, `0` diagnostics); port in `web_contracts`, wired in `main.ts` |
| **Pure DSP & WAV Cap** | `stemExporter.ts <= 500` LOC, zero browser/WebAudio globals, stereo PCM16 `22050 Hz`, peak `<= 0.95` |
| **ISP Port Ratchet** | Widen `BrowserFilePort.downloadTextFile` to `string or Uint8Array`; preserve `15` interfaces (`<= 4` methods) |
| **Lazy Compile & Slot** | Compile `cachedPlan` on demand, guard Play with `planLoadedInPlayback`, dynamic `getStemExportSlot` |
| **Goal Oracle Exit** | Advance `./scripts/goal-rehearsal-ux-oracle.sh` from `9/11` (`81.82%`) to `11/11` (`100.00%`) |

---

## 1. Worked End-to-End Flow & Architectural Goals

Follow choir director Nadia (`1440×900`) and divisi singer Rafi (`390×844`) through a completely offline stem export session:

1. **Frame a loop without playing first:** Nadia opens *Abide With Me* (`96 BPM`, `4/4`), switches to Rehearse mode (`\`), and sets the loop stepper to bars `1` through `2` (`5.0s` canonical span) without ever pressing Play (`cachedPlan === null`).
2. **Open Share Sheet & click Full Mix:** Nadia clicks **Share**, sees the active Practice Audio section, and clicks **Full Mix**. `EditorShell` compiles `PlaybackPlan` lazily from Go WASM, invokes `StemExportPort.renderStem` in `mode: "full"` with empty `mutedPartIds`, and receives a `~480 KB` stereo PCM16 WAV (`~5.4s`) in under `50ms`.
3. **Safe binary download & post-export Play:** `BrowserFileAdapter` copies the bytes via `new Uint8Array(content)` into a `Blob("audio/wav")`, triggers `abide-with-me-full.wav`, defers `URL.revokeObjectURL` by `5000ms`, and clears busy state immediately. If Nadia later presses Play, `planLoadedInPlayback === false` ensures `pbPlan.loadPlan(cachedPlan)` still executes once.
4. **Back-to-back isolated voice parts:** While the Share Sheet remains open, Nadia clicks **Soprano** and then **Bass**. Each click renders `mode: "hard-solo"` with empty `mutedPartIds` (`abide-with-me-soprano.wav` and `abide-with-me-bass.wav`), proving distinct waveforms (`rms > 0.003`, `diffRms > 0.005`).
5. **Slow tempo & eight-voice divisi isolation:** Rafi drops practice tempo to `75%` for a `> 20%` longer track, or loads `ssaattbb-choir` and exports `s1` and `s2` stems keyed strictly by `partId` with zero role collision and zero external network calls.

### Non-Negotiable Architectural Invariants

- **Strict ontology isolation (`docs/ontology.cue`):** `web_editor` may only import `web_contracts` (never `web_playback`). Define `StemExportRequest`, `StemExportResult`, and `StemExportPort` canonically in `web/src/contracts/playback.ts` and inject `createPureStemExporter()` from `web/src/main.ts` into `EditorShellDeps`.
- **Playback core purity & LOC cap (`purity.test.ts`):** Every non-test file under `web/src/playback/core/` must stay `<= 500` lines and contain zero forbidden tokens (`window`, `document`, `AudioContext`, `performance`, `setTimeout`, `editor`, `engraver`, `ScoreDTO`). Never name a local variable `window` (use `loopWin` or `sliceRange`).
- **Frozen `15`-interface ISP ratchet (`valueObjects.test.ts`):** `web/src/editor/domain/ports.ts` must keep strictly `15` `export interface` blocks with at most `4` methods each. Widen `BrowserFilePort.downloadTextFile` to `string | Uint8Array` rather than adding a fifth method or sixteenth interface.
- **Zero editor-domain or Go core churn:** Leave `pkg/core/**`, `cmd/**`, `web/index.html`, and `web/src/editor/domain/{actions,effects,editorSession,rehearsalPolicy,rehearsalState}.ts` completely untouched.
- **Protected & forbidden paths (hard proof gate):** Never modify `scripts/goal-rehearsal-ux-oracle.sh`, `scripts/goal-verify.sh`, `testdata/corpus/**`, `docs/ontology.cue`, `.bizwf/goals/**`, `.github/workflows/**`, `Makefile`, `go.mod`, or `go.sum`.

---

## 2. C4 Level 1 — System Context

In Vertical Epic 4, `jiwa` closes the final gap of the `free-choral-wedge` goal by turning compiled local playback plans into offline stereo `.wav` practice stems inside the browser, with zero server calls and zero changes to frozen local engines.

![C4 Level 1: System Context](./diagrams/04a-c4-context.excalidraw.svg)

*Canonical editable Excalidraw source: [04a-c4-context.excalidraw](./diagrams/04a-c4-context.excalidraw)*

### Context Actors & External Boundaries

| Actor or System | Type | Interaction Boundary |
| :--- | :--- | :--- |
| **Nadia (Choir Director)** | End User | Sets bar loops, exports Full Mix and isolated voice `.wav` stems offline |
| **Rafi (Divisi Singer)** | End User | Exports `75%` tempo and 8-voice (`S1`/`S2`, `T1`/`T2`) practice tracks |
| **Browser File & Blob API** | Runtime Host | Creates `Blob("audio/wav")`, triggers `<a download>`, defers URL revoke |
| **Go WASM, Verovio & Audio** | Frozen Upstream | Supplies `PlaybackPlan` via lazy `compilePlayback()`; zero Epic 4 edits |
| **Vitest, Playwright & Oracle** | Verification Gate | Certifies purity, ISP ratchet, `ac29`, `ac30`, and `11/11` goal oracle |

---

## 3. C4 Level 2 — Containers & Bounded Domains

This epic executes across **two sequentially ordered bounded domains** (`domains: [web-playback-stem-exporter, web-editor-stem-export-ui]`, `domain_waves: [web-playback-stem-exporter:1, web-editor-stem-export-ui:2]`), bridged cleanly through `web_contracts` and composed at `web/src/main.ts`.

![C4 Level 2: Container Architecture](./diagrams/04a-c4-containers.excalidraw.svg)

*Canonical editable Excalidraw source: [04a-c4-containers.excalidraw](./diagrams/04a-c4-containers.excalidraw)*

> **Layer-2 State Handoff Omission (`state_diagram_needed: false`):** Offline WAV export is a pure functional synthesis pipeline (`PlaybackPlan + StemExportRequest -> StemExportResult`) behind a single `idle`/`busy` UI guard inside `EditorShell`, not a cross-domain lifecycle or approval state machine, so `04a-state-handoff.excalidraw` is intentionally omitted.

### Bounded Domain Ownership Matrix (Ordered Wave 1 -> Wave 2)

| Domain (Wave) | Exclusive Write Paths | Read-Only Dependencies | Must Never Touch |
| :--- | :--- | :--- | :--- |
| **`web-playback-stem-exporter` (Wave 1)** | `web/src/contracts/{playback,index}.ts`, `web/src/playback/core/{errors,stemExporter}.ts`, `web/src/playback/index.ts`, `web/src/playback/core/__tests__/stemExporter.test.ts` | `web/src/playback/core/{validatedPlan,mixAndStage,tempoAndLoop,timbrePresets}.ts`, `web/src/playback/ports.ts`, `web/src/playback/core/__tests__/purity.test.ts` | `web/src/playback/webAudioPlayer.ts`, `web/src/playback/adapters/**`, `web/src/editor/**`, `web/src/main.ts`, `web/e2e/**`, `pkg/core/**`, protected paths |
| **`web-editor-stem-export-ui` (Wave 2)** | `web/src/main.ts`, `web/src/editor/domain/ports.ts`, `web/src/editor/adapters/{browserFileAdapter,shareSheetView,editorShell}.ts`, `web/src/styles/editor.css`, `web/src/editor/__tests__/{fakes,editorShell.test}.ts`, `web/src/editor/adapters/__tests__/{browserFileAdapter,shareSheetView}.test.ts`, `web/e2e/{ac29,ac30}-*.spec.ts` | Wave 1 exports on `main` (`StemExportPort` in `web/src/contracts`, `createPureStemExporter` in `web/src/playback`), `rehearsalState.ts`, `valueObjects.test.ts` | `web/src/contracts/**`, `web/src/playback/**`, `web/src/editor/domain/{actions,effects,editorSession,rehearsalPolicy,rehearsalState}.ts`, `pkg/core/**`, `web/index.html`, protected paths |

### Rationale for Ordered Waves (`web-playback-stem-exporter:1` -> `web-editor-stem-export-ui:2`)

1. **Compile-time contract & factory dependency:** Wave 2 imports `StemExportPort`, `StemExportRequest`, and `StemExportResult` from `web/src/contracts` inside `EditorShell` and imports `createPureStemExporter` from `web/src/playback` inside `web/src/main.ts`. Both land in Wave 1.
2. **Disjoint file ownership:** Wave 1 owns shared playback contracts, the pure DSP/RIFF engine, and its unit tests. Wave 2 owns `main.ts` composition, `BrowserFilePort` widening, browser download/UI adapters, CSS polish, and E2E suites. Zero files overlap.
3. **Early purity & oracle contract check:** Merging Wave 1 first immediately certifies `purity.test.ts` (`<= 500` LOC, zero browser tokens), `stemExporter.test.ts`, `check:stem-exporter-contracts`, and `bizwf ontology check --json` before Wave 2 wires the UI.

---

## 4. Ontology Delta (`docs/ontology.cue` & `coding-ontology/v1`)

### Ontology Delta Summary: Zero Changes (Frozen & Enforced via `web_contracts` + `main.ts`)

`docs/ontology.cue` is a protected path under the `free-choral-wedge` charter and already passes cleanly (`182` checked files, `0` diagnostics). Respecting its import rules requires placing the stem export port in `web_contracts` and wiring the concrete implementation in `web/src/main.ts` rather than importing `web_playback` from `EditorShell`.

| Ontology Domain | Declared `allowed_imports` | Epic 4 Architectural Compliance |
| :--- | :--- | :--- |
| **`web_contracts`** | `[]` | Gains pure type-only `StemExportRequest`, `StemExportResult`, `StemExportPort` in `playback.ts` |
| **`web_playback`** | `["web_contracts"]` | `stemExporter.ts` imports contracts from `../../contracts/playback` and implements `StemExportPort` |
| **`web_editor`** | `["web_contracts"]` | `EditorShell` imports `StemExportPort` only from `../../contracts`; zero imports from `web_playback` |
| **`web/src/main.ts`** | Composition root | Imports `createPureStemExporter` from `./playback` and injects it into `EditorShellDeps` |
| **`pkg/core/*`, `web_engraver`** | Pure stdlib / contracts | Completely untouched — zero AST, rational-beat, or Verovio modifications |

### `coding-ontology/v1` Craft Alignment (`System` Tier)

- **Pure core vs. impure shell:** Stereo DSP synthesis, peak normalization, and little-endian RIFF/WAVE binary encoding live purely inside `web/src/playback/core/stemExporter.ts`. `Blob` allocation, `<a download>`, `setTimeout` revocation, and DOM status updates stay strictly inside `web/src/editor/adapters/`.
- **Deep modules & cognitive ceilings:** `stemExporter.ts` exposes a narrow `3`-function surface (`encodeWav16`, `renderStemWav`, `createPureStemExporter`) hiding oscillator, 1-pole brightness LPF, 3-band formant resonance, ADSR, vibrato, pan, and RIFF framing behind cohesive helpers (`<= 50` LOC per helper, `<= 3` nesting depth, `<= 500` total LOC).
- **Consumer-owned ports & DIP:** `StemExportPort` is a `1`-method contract (`ISP <= 4`) owned by `web_contracts` and injected into `EditorShellDeps`, preserving testability with `FakeStemExporter` and keeping `ports.ts` locked at `15` interfaces.
- **Parse-don't-validate at boundaries:** `renderStemWav` validates `PlaybackPlan` via `ValidatedPlaybackPlan.fromDTO`, `LoopBracket` via `LoopWindow.fromBracket`, `TempoTrainerConfig` via `TempoTrainerState.fromDTO`, `StagePosition` via `StagePositionVO.fromDTO`, and `sampleRate` as an integer in `8000..96000` before synthesizing a single sample.

---

## 5. Frozen Cross-Domain & Package Contracts

### 5.1 Wave 1 Domain: `web-playback-stem-exporter`

#### A. Shared Port & DTO Contracts (`web/src/contracts/playback.ts`, `web/src/contracts/index.ts`)

```ts
// web/src/contracts/playback.ts (re-exported via web/src/contracts/index.ts & web/src/playback/index.ts)
export interface StemExportRequest {
  readonly plan: PlaybackPlan;
  readonly mix: MixState;
  readonly loopBracket?: LoopBracket | null;
  readonly tempo?: TempoTrainerConfig;
  readonly stagePositions?: Readonly<Record<string, StagePosition>>;
  readonly sampleRate?: number; // integer in [8000..96000], default 22050
}

export interface StemExportResult {
  readonly wavBytes: Uint8Array;
  readonly sampleRate: number;
  readonly channels: 2;
  readonly frameCount: number;
  readonly durationSec: number;
  readonly peakLinear: number;
}

export interface StemExportPort {
  renderStem(request: StemExportRequest): StemExportResult;
}
```

#### B. Pure RIFF/WAVE Encoder & Multi-Mode Stem Synthesizer (`web/src/playback/core/stemExporter.ts`, `errors.ts`, `index.ts`)

```ts
// web/src/playback/core/errors.ts (added union member):
//   | "ErrInvalidStemExport"

// web/src/playback/core/stemExporter.ts (<= 500 LOC, zero browser/WebAudio globals, never name a var `window`)
export type { StemExportPort, StemExportRequest, StemExportResult } from "../../contracts/playback";

export const DEFAULT_STEM_SAMPLE_RATE = 22050;
export const MIN_STEM_SAMPLE_RATE = 8000;
export const MAX_STEM_SAMPLE_RATE = 96000;
export const MAX_STEM_RELEASE_TAIL_SEC = 0.45;
export const MIN_EMPTY_STEM_FRAMES = 64;
export const STEM_PEAK_TARGET = 0.92;

export function encodeWav16(left: Float32Array, right: Float32Array, sampleRate: number): Uint8Array;
export function renderStemWav(request: StemExportRequest): StemExportResult;
export function createPureStemExporter(): StemExportPort;
```

| Synthesis Rule | Frozen Deterministic Behavior |
| :--- | :--- |
| **Canonical 44-Byte WAV** | Little-endian `RIFF` (`36 + dataBytes`), `WAVE`, `fmt ` (`16`, `fmt=1`, `ch=2`, `sampleRate`, `byteRate=sr*4`, `blockAlign=4`, `bits=16`), `data`. Clamp non-finite samples to `0` and `[-1..1]` into `int16` (`-32768..32767`). |
| **Input & Mode Validation** | Reject invalid `sampleRate` (non-integer or outside `8000..96000`), invalid `mix.mode` (must be `"full"`, `"spotlight"`, `"hard-solo"`, or `"missing-one"`), or mismatched channel lengths with `PlaybackDomainError("ErrInvalidStemExport", ...)`. |
| **Reuse Core Value Objects** | Validate via `ValidatedPlaybackPlan.fromDTO`, resolve profiles via `PartProfileResolver`, compute gains via `PartMixPolicy`, pan/LPF via `StagePositionVO`, loop bounds via `LoopWindow`, tempo via `TempoTrainerState`, timbres via `TimbreProfileVO`. |
| **Strict `partId` Keying** | Map mix gains, timbre profiles (falling back to `BUILTIN_TIMBRE_PRESETS` and `getFormantBankSpec` by family/role), and stage overrides strictly by `partId` so 8-voice divisi parts (`S1`/`S2`, `T1`/`T2`) isolate cleanly. |
| **Loop Slicing & Tempo** | Slice against `[loopWin.startSec, loopWin.endSec]` (or `[0, totalDurationSec]`). Clamp event onset with `Math.max(0, startSec + timingOffsetUs / 1e6)`, clip straddling durations to the slice, scale via `tempo.scaleDurationSec`, and bound release tail to `<= 0.45s`. |
| **DSP & Nyquist Clamping** | Dual detuned oscillators (`osc1`/`osc2`) with vibrato LFO, ADSR, 1-pole brightness LPF, 2-pole formant resonance, and constant-power stereo pan. Clamp every filter cutoff to `[30, 0.45 * sampleRate]` so `8000 Hz` never emits `NaN`. |
| **Normalization & Empty** | If `maxAbs > 1e-6`, scale stereo buffers by `0.92 / maxAbs` (`peakLinear <= 0.95`); otherwise keep silent zero samples. Emit at least `64` stereo frames (`256` data bytes) on empty/rest-only scores with zero `NaN` values. |

- **Public re-exports (`web/src/playback/index.ts`):** Re-export `encodeWav16`, `renderStemWav`, `createPureStemExporter`, and `type { StemExportPort, StemExportRequest, StemExportResult }`.

---

### 5.2 Wave 2 Domain: `web-editor-stem-export-ui`

#### A. Composition Root Wiring (`web/src/main.ts`)

```ts
// web/src/main.ts
import { createPureStemExporter, createWebAudioPlayer } from "./playback";
// ...
const stemExporter = createPureStemExporter();
const shell = new EditorShell({
  // existing ports unchanged...
  stemExporter,
});
```

- Preserves strict `docs/ontology.cue` separation (`web_editor` imports only `web_contracts`) while guaranteeing the live browser bundle always boots with a working pure offline stem exporter.

#### B. ISP-Safe Binary Download Port & Adapter (`ports.ts`, `browserFileAdapter.ts`)

```ts
// web/src/editor/domain/ports.ts (strictly 15 export interfaces, <= 4 methods each)
export interface BrowserFilePort {
  downloadTextFile(filename: string, content: string | Uint8Array, mimeType: string): void;
  pickBinaryFile(accept: string): Promise<PickedBinaryFile | null>;
  copyToClipboard(text: string): Promise<boolean>;
  setDirtyUnloadGuard(isDirty: boolean): void;
}
```

- **Strict `BlobPart` copy & deferred URL revoke (`browserFileAdapter.ts`):** When `content instanceof Uint8Array`, copy into a fresh `new Uint8Array(content)` before constructing `new Blob([payload], { type: mimeType })` (avoiding subarray leaks and strict `SharedArrayBuffer` type errors). Defer `URL.revokeObjectURL(url)` via `setTimeout(() => URL.revokeObjectURL(url), 5000)` (guarded by `typeof setTimeout === "function"`) so Chromium never truncates rapid consecutive `.wav` downloads.
- **Fake parity (`fakes.ts`):** Widen `FakeFiles.downloaded` entries to `{ name: string; content: string | Uint8Array; mimeType?: string }` and add `FakeStemExporter implements StemExportPort` (returning deterministic valid RIFF/WAVE bytes and recording `requests` plus optional `throwError`).

#### C. Dynamic `ShareSheetView` Slot Binding & Mobile Polish (`shareSheetView.ts`, `editor.css`)

```ts
// web/src/editor/adapters/shareSheetView.ts
export interface ShareSheetCallbacks {
  readonly dispatch: (action: EditorAction) => void;
  readonly stemExportSlot?: ShareSheetStemExportSlot | null;
  readonly getStemExportSlot?: () => ShareSheetStemExportSlot | null;
}
```

- **Eliminate stale closures:** Resolve `const slot = this.cb.getStemExportSlot ? this.cb.getStemExportSlot() : (this.cb.stemExportSlot ?? null);` on every `render(snap)`, store `this.activeAudioSlot = slot`, and dispatch audio button clicks through `this.activeAudioSlot?.onExportFull()` / `onExportPart(partId, slug)`.
- **Accessibility & layout hygiene:** Set `aria-busy="true"` / `"false"` on `share-audio-slot` matching `vm.isAudioBusy()`. Keep `share-audio-slot` hidden with `0` buttons when neither callback nor static slot is provided. Add `.jiwa-btn:disabled` styling and `overflow-wrap: anywhere` on `.jiwa-share-audio-status` in `editor.css` so SATB and 8-voice SSAATTBB fit inside `390×844` with `<= 1px` horizontal overflow and zero forbidden jargon (`"Share #s="`, `"Cmd+K"`, `"Fork to Arrange"`).

#### D. `EditorShell` Lazy Compile, `planLoadedInPlayback` Guard & Busy Lifecycle (`editorShell.ts`)

```ts
// web/src/editor/adapters/editorShell.ts
// EditorShellDeps addition (type imported strictly from "../../contracts"):
//   readonly stemExporter?: StemExportPort;
```

| Coordinator Responsibility | Frozen Deterministic Behavior |
| :--- | :--- |
| **Lazy Compile + Play Guard** | Track `planLoadedInPlayback = false`. Stem export lazily compiles `cachedPlan` without calling `loadPlan`. `StartPlayback` calls `pbPlan.loadPlan(cachedPlan)` whenever `!planLoadedInPlayback` (setting it `true`), preserving post-export Play with zero duplicate compiles. |
| **Cache & Status Reset** | Reset `this.cachedPlan = null`, `this.planLoadedInPlayback = false`, and `this.stemStatusText = ""` in `handleCoreResult` (edits, loads, presets, timbre) AND inside `HydrateRehearsalLink` on success. Set `this.planLoadedInPlayback = true` after `CompileAndHotSwapPlan`. |
| **Explicit Mix Mode Overrides** | `onExportFull()` calls `renderStem` with `{ mode: "full", focusedPartId: null, mutedPartIds: [] }`. `onExportPart(partId, slug)` calls `renderStem` with `{ mode: "hard-solo", focusedPartId: partId, mutedPartIds: [] }`. Both pass active `rehearsal.loopBracket`, `rehearsal.tempoTrainer`, and `rehearsal.stagePositions`. |
| **Deterministic Filenames** | Sanitize `score.metadata.title` to lowercase ASCII `[a-z0-9]` joined by `-` (fallback `"score"`), producing `<score-slug>-full.wav` and `<score-slug>-<slug>.wav`. |
| **Busy Guard & Error Handling** | Track `stemBusyTarget` and `stemStatusText`; ignore clicks while busy. Render, trigger `downloadTextFile(filename, wavBytes, "audio/wav")`, report status or catch errors without `console.error`, clear `stemBusyTarget = null` in `finally`, and keep `share-sheet` open. |

---

## 6. Performance Envelopes & Ordered Verification Gates

### System Envelopes

| Metric or Gate | Target | Hard Ceiling | PRD Link |
| :--- | :---: | :---: | :--- |
| **Goal Oracle Progress** | `11/11` (`100.00%`) | `0` regressions on Checks 1–10 | `AC-10` |
| **2-Bar Stereo Render (`22050 Hz`)** | `< 50 ms` | `< 500 ms` in headless Chromium | `AC-2`, `AC-9` |
| **Purity & Port Ratchets** | `~330` LOC, `15` ports | `<= 500` LOC, `15` interfaces (`<= 4` methods) | `AC-1`, `AC-4` |
| **Audio Fidelity & Separation** | Peak `0.92`, `diffRms > 0.005` | Peak `<= 0.95`, `rms > 0.003`, zero `NaN` | `AC-2`, `AC-3` |
| **Offline & Mobile Fit** | `0` requests, `0px` overflow | `<= 1px` overflow at `390×844`, `0` HTTP `>= 400` | `AC-7`, `AC-9` |

### Ordered Verification Sequence (Wave 1 -> Wave 2 -> Final Certification)

1. **Wave 1 Gate (`web-playback-stem-exporter`, `AC-1`–`AC-3`):**
   - `npm --prefix web run typecheck && npm --prefix web run test -- stemExporter purity` verifying `FX-01a..c`, `FX-02a..g`, `FX-03a..g`, `<= 500` LOC, and zero banned purity identifiers.
   - `bizwf ontology check --json` (`status: "ok"`, `0` diagnostics).
2. **Wave 2 Gate (`web-editor-stem-export-ui`, `AC-4`–`AC-9`):**
   - `npm --prefix web run typecheck && npm --prefix web run test` verifying `valueObjects.test.ts` (`15` interfaces), `browserFileAdapter.test.ts` (binary Blob + `5000ms` deferred revoke), `shareSheetView.test.ts` (default hidden + dynamic getter + `aria-busy`), and `editorShell.test.ts` (lazy compile, `planLoadedInPlayback`, full/hard-solo, busy guard, error path).
   - `npx --prefix web playwright test e2e/ac29-rehearsal-dock-mobile-stage-share.spec.ts e2e/ac30-offline-wav-stem-export.spec.ts` certifying visible audio slot in `ac29`, mobile `390×844` fit, and all four `ac30` offline scenarios (Full/Soprano/Bass isolation, `75%` tempo scaling, 8-voice `S1`-vs-`S2` divisi note entry + isolation, zero console/page/network errors).
3. **Final Epic Certification Gate (Stage 7, `AC-10`):**
   - `go test -race -count=1 ./pkg/core/...`, `bizwf ontology check --json`, and `./scripts/goal-rehearsal-ux-oracle.sh` passing **11/11 checks (`BIZWF_ORACLE_METRIC=100.00`)** with zero diffs outside Allowed Paths.

---

## 7. 12-Factor App & 12-Factor Agent Enforcement

| Factor | System-Level Enforcement in `offline-wav-stem-export` |
| :--- | :--- |
| **Codebase & Dependencies (I, II)** | Single monorepo; zero new npm or Go dependencies (no `lamejs`, `ffmpeg.wasm`, or external encoders) |
| **Config & Backing Services (III, IV)** | Zero servers, credentials, or outbound network calls; local Blob downloads isolated behind `BrowserFilePort` |
| **Stateless Pure Core (VI)** | `encodeWav16` and `renderStemWav` are pure deterministic functions (`inputs -> Uint8Array`), zero shared mutable state |
| **Build/Runtime Parity (V, X)** | Unchanged `?v=<sha256>` WASM cache-busting; Vitest and offline headless Chromium run identical DSP math |
| **Observability & Agentic Contracts (XI, 12-Factor)** | Frozen `data-testid` hooks (`share-audio-slot`, `export-stem-full`, `export-stem-part-<slug>`, `stem-export-status`), `aria-busy`, and deterministic WAV headers |

---

## 8. `AGENTS.md` Architecture Standards Audit (No `04b` Required)

| `AGENTS.md` Standard | Status | Architectural Compliance Evidence |
| :--- | :---: | :--- |
| **1.1 Pure Go Core (`pkg/core`)** | **PASS** | Completely untouched in Epic 4; zero Go AST, command, or rational-beat changes |
| **1.2 TypeScript Web UI (`web/`)** | **PASS** | Zero direct AST mutations; reads compiled `PlaybackPlan` via `ScoreQueryPort` and keeps `web_editor` isolated to `web_contracts` |
| **1.3 Delegated Engraving & Asset Hashing** | **PASS** | Zero custom engraving or *notasi angka* footprint; `?v=<sha256>` WASM cache-busting untouched |
| **2. Clean Repo & Spec Conventions** | **PASS** | Plain Markdown under `docs/epics/offline-wav-stem-export/` with paired Excalidraw v2 scenes and zero YAML frontmatter |
| **3. Deterministic Verification Gates** | **PASS** | Go test zero-regression, TS typecheck, Vitest purity/ISP/unit suites, real Demo & preset Playwright E2E (`ac29`/`ac30`), and `11/11` goal oracle |

**Determination:** Zero repository architecture standards require amendment; **`04b-arch-amendment.md` is intentionally omitted**.

---

## 9. Bounded Domain Handoff Brief for Stage 4 (`tech-lead-domain`)

Upon sign-off of `04a-trd-i-c4.md`, Stage 4 executes **two ordered waves**:

1. **Wave 1 — `domains/web-playback-stem-exporter/` (`web/src/contracts/{playback,index}.ts`, `web/src/playback/core/{errors,stemExporter}.ts`, `web/src/playback/index.ts`, `web/src/playback/core/__tests__/stemExporter.test.ts`):**
   - Add `StemExportRequest`, `StemExportResult`, and `StemExportPort` to `web/src/contracts/playback.ts` and re-export via `web/src/contracts/index.ts`.
   - Add `"ErrInvalidStemExport"` to `web/src/playback/core/errors.ts`.
   - Implement `encodeWav16`, `renderStemWav`, and `createPureStemExporter` in `web/src/playback/core/stemExporter.ts` (`<= 500` LOC, zero browser/WebAudio globals, never use identifier `window`), reusing `ValidatedPlaybackPlan`, `PartProfileResolver`, `PartMixPolicy` (keyed by `partId`), `StagePositionVO`, `LoopWindow`, `TempoTrainerState`, `TimbreProfileVO`, `BUILTIN_TIMBRE_PRESETS`, and `getFormantBankSpec`, with Nyquist clamping (`30..0.45 * sampleRate`), `<= 0.45s` release tail cap, `0.92` peak normalization, and `>= 64` silent frames for empty scores. Re-export all six contract symbols from `web/src/playback/index.ts`.
   - Add `stemExporter.test.ts` covering `FX-01a..c`, `FX-02a..g`, and `FX-03a..g`, and certify `npm --prefix web run typecheck`, `npm --prefix web run test -- stemExporter purity`, and `bizwf ontology check --json`.
2. **Wave 2 — `domains/web-editor-stem-export-ui/` (`web/src/main.ts`, `web/src/editor/domain/ports.ts`, `web/src/editor/adapters/{browserFileAdapter,shareSheetView,editorShell}.ts`, `web/src/styles/editor.css`, `web/src/editor/**/__tests__/**`, `web/e2e/{ac29,ac30}-*.spec.ts` — begins after Wave 1 merges onto `main`):**
   - Wire `stemExporter: createPureStemExporter()` in `web/src/main.ts` so `EditorShell` imports `StemExportPort` strictly from `../../contracts`.
   - Widen `BrowserFilePort.downloadTextFile` to `string | Uint8Array` (keeping `15` interfaces, `<= 4` methods each); update `BrowserFileAdapter` to copy `Uint8Array` via `new Uint8Array(content)` into `Blob` and defer `URL.revokeObjectURL` (`5000ms`).
   - Add `getStemExportSlot` and `aria-busy` to `ShareSheetView` (preserving default-hidden behavior when omitted), polish `.jiwa-btn:disabled` and `.jiwa-share-audio-status` in `editor.css`, and wire `EditorShell` with lazy `cachedPlan` compile, `planLoadedInPlayback` Play guard, Full/`hard-solo` empty-mute overrides, deterministic `<score-slug>-<part-slug>.wav` filenames, `stemBusyTarget` guard, and `finally` cleanup.
   - Update `fakes.ts` (`FakeFiles` + `FakeStemExporter`), `browserFileAdapter.test.ts`, `shareSheetView.test.ts`, `editorShell.test.ts`, and `ac29`; add `ac30-offline-wav-stem-export.spec.ts` (`E2E-1..4`); and certify `go test -race -count=1 ./pkg/core/...`, `npm --prefix web run typecheck`, `npm --prefix web run test`, `bizwf ontology check --json`, and **11/11 (`100.00%`)** `./scripts/goal-rehearsal-ux-oracle.sh`.
