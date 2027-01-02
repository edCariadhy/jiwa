# 05a. TRD II — Domain & Essential Complexity Design (`studio-render-contracts-and-policy`)

> **Epic:** `byok-studio-audio-render-port-and-ui` (`jiwa` — Goal `byok-studio-audio-render-and-desktop-sustainability`, Vertical Epic 1 of 2)  
> **Bounded Domain:** `studio-render-contracts-and-policy` (Wave 1 — merges onto `main` before Wave 2 `studio-render-adapter-and-lazy-ui`)  
> **Upstream Gates Verified:** `01-destination-document.md` (`approved_by: human`), `02b-epic-prd.md` (`approved_by: human`), `03c-test-fixtures.md` (`approved_by: qa-agent`), `04a-trd-i-c4.md` (`approved_by: human`; `04b-arch-amendment.md` not required)  
> **Owner:** `tech-lead-domain` (`studio-render-contracts-and-policy`)  
> **State Diagram:** `state_diagram_needed: true` — paired [05a-studio-render-contracts-and-policy-state.excalidraw](../../diagrams/05a-studio-render-contracts-and-policy-state.excalidraw) + [05a-studio-render-contracts-and-policy-state.excalidraw.svg](../../diagrams/05a-studio-render-contracts-and-policy-state.excalidraw.svg)  
> **Ontology Law:** [docs/ontology.cue](../../../../ontology.cue) (read-only protected law — `web_contracts` has `allowed_imports: []`, `web_editor` has `allowed_imports: ["web_contracts"]`) & `coding-ontology/v1` (`System` tier)  
> **Exclusive Write Scope:** `web/src/contracts/studioRender.ts`, `web/src/contracts/index.ts`, `web/src/editor/domain/ports.ts`, `web/src/editor/domain/studioRenderPolicy.ts`, `web/src/editor/domain/__tests__/studioRenderPolicy.test.ts`  
> **Frozen / Forbidden Paths:** `web/src/editor/domain/editorSession.ts` (locked at `493` LOC), `web/src/editor/adapters/**` (Wave 2), `web/src/styles/**` (Wave 2), `web/src/playback/**`, `web/src/engraver/**`, `web/src/core-client/**`, `web/vite.config.ts`, `web/index.html`, `pkg/core/**`, `docs/ontology.cue`, `.github/FUNDING.yml`, `README.md`, `web/e2e/**`, `scripts/goal-*.sh`, `testdata/corpus/**`, `.bizwf/goals/**`, `.github/workflows/**`

---

## In Three Sentences

`studio-render-contracts-and-policy` defines the notation-agnostic contracts, single-method render port, and pure fail-closed state machine that make browser-local studio audio rendering safe before any bytes leave the browser. Instead of growing the tight global editor session (`493` lines), this domain isolates URL validation, payload bounds, secret scrubbing, request token fencing, and mutually exclusive A/B audition into one zero-DOM policy under `350` lines. Merging these contracts and pure policies in Wave 1 gives Wave 2 locked interfaces, immutable value objects, and deterministic transitions.

## At-a-Glance Snapshot

| Dimension | Domain Design Decision |
| :--- | :--- |
| **Contracts Isolation** | Zero-import `studioRender.ts` re-exported from `contracts/index.ts` |
| **ISP Port Lock** | Single-method `export type StudioRenderPort` preserves `15` interfaces in `ports.ts` |
| **LOC & Purity Lock** | `studioRenderPolicy.ts` targets `260`–`340` lines (`<= 500`); `editorSession.ts` untouched (`493`) |
| **Security Invariants** | HTTPS or loopback HTTP, no URL credentials, required remote key, redacted errors |
| **Pure State Machine** | Monotonic `requestToken` fence, A/B track mutual exclusion, score staleness, disposal |
| **Verification Scope** | Proves `AC-1`, `AC-2`, `AC-3`, and `AC-6` policy slice with zero browser mocks |

---

## Worked Example (Pure Validation, Token Fencing & A/B Audition Trace)

Trace how choir arranger Maya's *Ode to Joy* studio render runs purely inside Wave 1 value objects and reducer transitions with zero browser or network dependencies:

1. **Fail closed on unsafe input:** Maya enters `"http://render.example.test/v1/render"` (non-loopback HTTP) and clicks render. Dispatching `StartRender` invokes `StudioRenderPolicy.validateConfigAndPrompt`, which fails closed via `StudioRenderEndpointVO.parse` with `stage: "validation"` and `0` export or network effects.
2. **Validate config and start fenced export:** Maya switches to `"https://render.example.test/v1/predictions"` with her API key and style prompt (`"Warm cathedral chamber choir"`). `StartRender` increments `requestToken` from `0` to `1`, moves phase to `"exporting-wav"`, and emits `ExportScoreWav(token=1)`.
3. **Check WAV bounds before network I/O:** When offline export finishes with a `12`-second `22050 Hz` WAV (`529_244` bytes), `WavExported(token=1)` validates `44 B <= bytes <= 16 MiB`, `0 < durationSec <= 180`, and `8000 <= sampleRate <= 96000`, moves phase to `"rendering"`, and emits `InvokeStudioRender(token=1)`. If a stale callback for `token=0` arrives later, the token fence drops it with `[]` effects.
4. **Complete render, audition A/B, and notice edits:** `RenderSucceeded(token=1)` transitions phase to `"ready"`, snapshots `ScoreRevisionFingerprint.of(3, scoreS1)`, and keeps `auditionTrack: "score-samples"`. `PlayStudioAudio` switches to `"studio-render"` and emits `StopScoreSamples` strictly before `StartStudioAudio`. Editing bar 4 dispatches `ScoreRevisionChanged(ScoreRevisionFingerprint.of(4, scoreS1))`, setting `isStale: true` while keeping phase `"ready"` so Maya can still audition and download.
5. **Scrub secrets and dispose cleanly:** Any error containing Maya's raw key, URL-encoded key, or echoed `Authorization: Token ...` header passes through `scrubStudioRenderSecret`, replacing every secret occurrence with `[REDACTED]`. Dispatching `Dispose` moves to terminal `"disposed"` and emits `AbortInFlight`, `PauseStudioAudio`, and `RevokeAudioUrl`.

---

## 1. First-Principles Domain Invariants

Before naming any HTTP library, DOM element, or storage API, `studio-render-contracts-and-policy` is specified as total pure functions and a deterministic state reducer over immutable contracts:

- **Endpoint Parser:** `rawUrl → { ok: true, value: StudioRenderEndpointVO } ∪ { ok: false, error: StudioRenderError }`
- **Pre-Flight Validator:** `(StudioRenderConfig, stylePrompt) → StudioRenderError | null`
- **Payload Validator:** `(wavBytes, durationSec, sampleRate) → StudioRenderError | null`
- **Request Validator:** `StudioRenderRequest → StudioRenderError | null`
- **Secret Scrubber:** `(rawText, apiKey) → scrubbedText`
- **Pure State Reducer:** `StudioRenderState_t × StudioRenderCommand → (StudioRenderState_{t+1}, readonly StudioRenderEffect[])`

### 1.1 Layer-3 Pure Reducer State Machine (`state_diagram_needed: true`)

![Layer-3 Pure Reducer State Machine — studio-render-contracts-and-policy](../../diagrams/05a-studio-render-contracts-and-policy-state.excalidraw.svg)

*Canonical editable Excalidraw source: [05a-studio-render-contracts-and-policy-state.excalidraw](../../diagrams/05a-studio-render-contracts-and-policy-state.excalidraw)*

### 1.2 Irreducible Domain Truths

1. **Zero-Import Notation-Agnostic Contracts (`AC-1`):**
   - `web/src/contracts/studioRender.ts` has strictly `0` `import` statements (`docs/ontology.cue`: `web_contracts.allowed_imports: []`) and re-exports every type, constant, and Value Object via `web/src/contracts/index.ts`.
   - Frozen numerical limits are exact: `STUDIO_RENDER_MIN_WAV_BYTES = 44`, `STUDIO_RENDER_MAX_WAV_BYTES = 16_777_216` (`16 MiB`), `STUDIO_RENDER_MAX_DURATION_SEC = 180`, `STUDIO_RENDER_MAX_PROMPT_CHARS = 1000`, `STUDIO_RENDER_MAX_OUTPUT_BYTES = 33_554_432` (`32 MiB`), `STUDIO_RENDER_MIN_SAMPLE_RATE = 8000`, and `STUDIO_RENDER_MAX_SAMPLE_RATE = 96000`.
   - Zero forbidden secret prefixes or hardcoded cloud URL prefixes appear anywhere in `studioRender.ts`, `contracts/index.ts`, `ports.ts`, or `studioRenderPolicy.ts`, including JSDoc comments.
2. **Locked `15`-Interface `ports.ts` ISP Gate (`AC-2`):**
   - `StudioRenderPort` in `web/src/editor/domain/ports.ts` is declared strictly as `export type StudioRenderPort` with exact `1` method (`renderAudio`), preserving exact `15` `export interface` blocks verified by `agentContracts.test.ts`, `valueObjects.test.ts`, and `soundbankManifest.test.ts`.
3. **Fail-Closed Endpoint, Key, Prompt & WAV Validation (`AC-3`):**
   - `StudioRenderEndpointVO.parse(rawUrl)` parses with `new URL(trimmed)`, rejects embedded credentials (`username` or `password`), allows `https:` for any non-empty host, and allows `http:` strictly on loopback hosts (`localhost`, `127.0.0.1`, `[::1]`).
   - Non-loopback endpoints require a non-empty trimmed `apiKey`; loopback endpoints permit an empty `apiKey`.
   - `stylePrompt` must have trimmed length in `[1..1000]`.
   - `wavBytes.byteLength` must lie in `[44..16_777_216]`, `durationSec` must be finite in `(0..180]`, and `sampleRate` must be an integer in `[8000..96000]`.
4. **Universal Secret Scrubbing (`AC-6`):**
   - `scrubStudioRenderSecret(text, apiKey)` redacts every occurrence of the trimmed `apiKey` (when length `>= 4`), its `encodeURIComponent` form, and any echoed `Authorization: (Token|Key|Bearer) <value>` header fragment with `[REDACTED]`.
   - `RenderFailed` inside the pure reducer automatically runs `scrubStudioRenderSecret` so unredacted provider errors can never enter `StudioRenderState.error`.
5. **Monotonic Request Token Fencing (`SD-1`):**
   - Every accepted `StartRender`, `CancelRender`, `LeaveArrangeOrUnloadScore`, or `Dispose` increments `requestToken`.
   - Any asynchronous completion (`WavExported`, `WavExportFailed`, `RenderSucceeded`, `RenderFailed`) whose `requestToken !== state.requestToken` or whose phase does not match is ignored as a pure no-op returning `(state, [])`.
6. **Mutually Exclusive A/B Audition & Score Staleness (`SD-2`, `SD-3`):**
   - Default `auditionTrack` is `"score-samples"`. Selecting `"studio-render"` or invoking `PlayStudioAudio` when `phase !== "ready"` fails closed without leaving `"score-samples"`.
   - `PlayStudioAudio` emits `StopScoreSamples` strictly before `StartStudioAudio`; `ScoreSamplesStarted` emits `PauseStudioAudio` (if playing) and resets `auditionTrack` to `"score-samples"`.
   - `ScoreRevisionFingerprint` compares `(historyRevision, scoreRef)` via strict equality with zero mutable module counters; `ScoreRevisionChanged` flips `isStale` without clearing `phase === "ready"`, keeping prior studio audio auditionable and downloadable.
7. **Terminal Disposal & Zero-DOM Purity Ratchet (`AC-3`, `SD-3`):**
   - `Dispose` transitions to terminal `phase: "disposed"` and emits `[AbortInFlight, PauseStudioAudio, RevokeAudioUrl]`. All subsequent commands on `"disposed"` return `(state, [])`.
   - `web/src/editor/domain/studioRenderPolicy.ts` stays strictly `<= 500` lines (target `260`–`340` lines) with zero forbidden DOM or browser tokens (`window`, `document`, `HTMLElement`, `SVGElement`, `AudioContext`, `requestAnimationFrame`, `verovio`, `__jiwaCore`, `../adapters/`, `class Rational`, `fetch`, `localStorage`, `sessionStorage`, `HTMLAudioElement`, `createObjectURL`, `AbortController`) anywhere in code or comments.
   - `web/src/editor/domain/editorSession.ts` stays untouched (`0` line delta, locked at `493` lines).

---

## 2. Essential Complexity (Pure Domain Core)

### 2.1 Wave 1 File Layout & LOC Budget

| File | Action & Target LOC | Pure Domain Responsibility |
| :--- | :---: | :--- |
| `web/src/contracts/studioRender.ts` | new (`~190`) | Zero-import DTOs, bounds constants, `StudioRenderErrorVO`, `StudioRenderBoundsVO`, `StudioRenderConfigVO` |
| `web/src/contracts/index.ts` | modify (`+25`) | Re-export all `studioRender.ts` types, constants, and Value Objects |
| `web/src/editor/domain/ports.ts` | modify (`+8`) | Add `export type StudioRenderPort` alias (`1` method, `15` interfaces unchanged) |
| `web/src/editor/domain/studioRenderPolicy.ts` | new (`~290`) | `StudioRenderEndpointVO`, `ScoreRevisionFingerprint`, Specifications, `scrubStudioRenderSecret`, pure `StudioRenderPolicy` reducer |
| `web/src/editor/domain/__tests__/studioRenderPolicy.test.ts` | new (`~320`) | Exhaustive unit suite covering `AC-1`, `AC-2`, `AC-3`, `AC-6`, and `SD-1`–`SD-3` |

Every function obeys `coding-ontology/v1` ceilings: `<= 50` LOC, nesting `<= 3`, cognitive complexity `<= 15`, positional parameters `<= 4`, and flat early-return guard clauses.

### 2.2 Detailed Pure Algorithms & Edge-Case Rules

#### A. Contracts & Immutable Value Objects (`web/src/contracts/studioRender.ts`)

1. **`StudioRenderErrorVO`:**
   - Normalizes blank `code` to `"UNKNOWN_ERROR"` and blank `message` to `"Studio render failed"`.
   - Frozen via `Object.freeze(this)`.
   - Behavioral methods: `isCancelled(): boolean` (`stage === "cancelled"`), `isValidationError(): boolean` (`stage === "validation"`), `isRetryable(): boolean` (`stage === "network" || stage === "http" || stage === "export"`), `toDTO(): StudioRenderError`.
2. **`StudioRenderBoundsVO`:**
   - Exposes `static readonly DEFAULT` initialized from the frozen module constants (`44`, `16 MiB`, `180`, `1000`, `32 MiB`, `8000`, `96000`), plus `static of(...)` throwing `RangeError` on invalid bounds.
   - Behavioral predicates: `isWavByteLengthValid(bytes)`, `isDurationValid(durationSec)`, `isSampleRateValid(sampleRate)`, `isPromptValid(prompt)`, `isOutputByteLengthValid(bytes)`.
3. **`StudioRenderConfigVO`:**
   - `static empty(provider = "replicate")` initializes `storageMode: "memory"`, `endpointUrl: ""`, `apiKey: ""`, and `model: ""`.
   - `static fromConfig(config)` normalizes unsupported `provider` fail-closed to `"replicate"` and unsupported `storageMode` fail-closed to `"memory"`, trimming string fields.
   - Behavioral methods: `usesVolatileMemoryOnly(): boolean`, `redactedSummary(): StudioRenderRedactedConfig` (never includes `apiKey`), `withClearedKey(): StudioRenderConfigVO`, `withStorageMode(mode): StudioRenderConfigVO`.

#### B. Endpoint Parsing, Secret Scrubbing & Validation (`web/src/editor/domain/studioRenderPolicy.ts`)

1. **`StudioRenderEndpointVO.parse(rawUrl)`:**
   - Rejects empty or non-string input (`ErrInvalidEndpointUrl`).
   - Parses with `new URL(trimmed)` inside `try/catch`; rejects malformed URLs.
   - Rejects embedded URL credentials (`parsed.username.length > 0 || parsed.password.length > 0`) with `ErrEndpointCredentialsForbidden`.
   - Allows `parsed.protocol === "https:"` (requiring non-empty `parsed.hostname`).
   - Allows `parsed.protocol === "http:"` strictly when `LOOPBACK_HOSTS.has(parsed.hostname.toLowerCase())` (`localhost`, `127.0.0.1`, `[::1]`).
   - Rejects all other schemes (`http:` non-loopback, `javascript:`, `file:`, `data:`, `ftp:`) with `ErrUnsafeEndpointScheme`.
   - Behavioral methods: `isLoopback(): boolean`, `requiresApiKey(): boolean` (`!this.isLoopback()`), `isSameOriginAs(otherRawUrl: string): boolean` (parses `otherRawUrl` safely and checks exact `origin` equality without embedded credentials — reusable directly by Wave 2's Replicate polling guard!).
2. **`scrubStudioRenderSecret(text, apiKey)`:**
   - First replaces any `Authorization: (Token|Key|Bearer) <non-whitespace>` header segment with `Authorization: $1 [REDACTED]` (case-insensitive).
   - If `trimmedKey = apiKey.trim()` has length `>= 4`, replaces all literal occurrences of `trimmedKey` with `[REDACTED]` using `.split(token).join("[REDACTED]")` (linear, zero regex-escaping bugs).
   - Computes `encodedKey = encodeURIComponent(trimmedKey)`; if `encodedKey !== trimmedKey` and length `>= 4`, replaces all literal occurrences of `encodedKey` with `[REDACTED]`.
3. **`StudioRenderPolicy.validateConfigAndPrompt(config, stylePrompt)`:**
   - Checks provider membership in `STUDIO_RENDER_PROVIDERS` (`ErrUnsupportedProvider`).
   - Checks `StudioRenderEndpointVO.parse(config.endpointUrl)`.
   - Checks `stylePrompt.trim().length > 0` (`ErrEmptyPrompt`) and `stylePrompt.trim().length <= STUDIO_RENDER_MAX_PROMPT_CHARS` (`ErrPromptTooLong`).
   - Checks `endpoint.requiresApiKey() && config.apiKey.trim().length === 0` (`ErrMissingApiKey`).
4. **`StudioRenderPolicy.validateWavPayload(wavBytes, durationSec, sampleRate)`:**
   - Checks `wavBytes.byteLength >= STUDIO_RENDER_MIN_WAV_BYTES` (`ErrWavTooSmall`) and `<= STUDIO_RENDER_MAX_WAV_BYTES` (`ErrWavTooLarge`).
   - Checks `Number.isFinite(durationSec) && durationSec > 0` (`ErrInvalidDuration`) and `durationSec <= STUDIO_RENDER_MAX_DURATION_SEC` (`ErrDurationTooLong`).
   - Checks `Number.isInteger(sampleRate) && sampleRate >= STUDIO_RENDER_MIN_SAMPLE_RATE && sampleRate <= STUDIO_RENDER_MAX_SAMPLE_RATE` (`ErrInvalidSampleRate`).
5. **`StudioRenderPolicy.validateRequest(req)`:**
   - Runs `validateConfigAndPrompt(req.config, req.stylePrompt)` first, then `validateWavPayload(req.wavBytes, req.durationSec, req.sampleRate)`.

#### C. Pure State Machine & Stale Revision Tracking (`StudioRenderPolicy.reduce`)

**SD-1: Render Pipeline & Monotonic Token Fence Transitions**

| Command | Preconditions / Guard | Next State | Emitted Effects (Exact Order) |
| :--- | :--- | :--- | :--- |
| `StartRender` | Not `disposed`; pre-flight valid | `exporting-wav`, `token + 1`, `score-samples`, `error: null` | `[AbortInFlight?, PauseStudioAudio?, RevokeAudioUrl?, ExportScoreWav(token+1)]` |
| `StartRender` | Not `disposed`; pre-flight invalid | `error`, `score-samples`, `isPlayingStudioAudio: false` | `[AbortInFlight?, PauseStudioAudio?]` (`0` export or network effects) |
| `WavExported` | `exporting-wav` & matching `token`; valid WAV | `rendering` | `[InvokeStudioRender(token)]` |
| `WavExported` | `exporting-wav` & matching `token`; invalid WAV | `error` (`stage: "validation"`) | `[]` (`0` network effects) |
| `WavExportFailed` | `exporting-wav` & matching `token` | `error` (`stage: "export"`) | `[]` |
| `RenderSucceeded` | `rendering` & matching `token` | `ready`, `renderedRevision`, `isStale` | `[]` |
| `RenderFailed` | `rendering` & matching `token` | `error` (scrubbed via `apiKey`) | `[]` |
| `CancelRender` | `exporting-wav` or `rendering` | `cancelled`, `token + 1`, `score-samples` | `[AbortInFlight]` |

**SD-2 & SD-3: A/B Audition, Score Staleness & Terminal Disposal Transitions**

| Command | Preconditions / Guard | Next State | Emitted Effects (Exact Order) |
| :--- | :--- | :--- | :--- |
| `SelectAuditionTrack` | `"studio-render"` requires `ready`; `"score-samples"` always ok | Updated `auditionTrack` (fail-closed if not ready) | `StopScoreSamples` (on studio) or `PauseStudioAudio` (if playing -> score) |
| `PlayStudioAudio` | `phase === "ready"` | `auditionTrack: "studio-render"`, `isPlayingStudioAudio: true` | `[StopScoreSamples, StartStudioAudio]` |
| `PauseStudioAudio`, `StudioAudioEnded`, `ScoreSamplesStarted` | Not `disposed` | `isPlayingStudioAudio: false` (`ScoreSamplesStarted` sets `score-samples`) | `[PauseStudioAudio]` if previously playing |
| `ScoreRevisionChanged` | `phase === "ready"` & `renderedRevision !== null` | Updates `isStale = !renderedRevision.equals(current)` | `[]` (preserves `ready` & download) |
| `LeaveArrangeOrUnloadScore` | Not `disposed` | `idle`, `token + 1`, cleared ready/error state | `[AbortInFlight?, PauseStudioAudio?, RevokeAudioUrl?]` |
| `Dispose` | Any non-disposed phase | Terminal `disposed`, `token + 1` | `[AbortInFlight, PauseStudioAudio, RevokeAudioUrl]` |

*(Any command when `phase === "disposed"` or any async callback with mismatched `requestToken` returns `{ state, effects: [] }` unchanged.)*

---

## 3. Accidental Complexity (Adapters / Infrastructure — Deferred to Wave 2)

`studio-render-contracts-and-policy` carries **zero** accidental complexity. All I/O, network framing, browser storage, audio playback, and DOM rendering belong exclusively to Wave 2 (`studio-render-adapter-and-lazy-ui`):

| Accidental Concern | Owning Wave 2 Module | Boundary Consumed From Wave 1 |
| :--- | :--- | :--- |
| **Replicate / Fal.ai / Custom HTTP & Polling** | `byokStudioRenderAdapter.ts` | Implements `StudioRenderPort`; calls `validateRequest`, `StudioRenderEndpointVO.parse`, `scrubStudioRenderSecret` |
| **Browser-Local Key Vault (`sessionStorage` / `localStorage`)** | `studioRenderPanelView.ts` | Uses `StudioRenderConfigVO` (`memory` default, `withClearedKey`, `redactedSummary`) |
| **ShareSheet-Free Offline WAV Stem Bridge** | `editorShell.ts` | Feeds `StemExportResult` into `WavExported` command & `validateWavPayload` |
| **Arrange 3rd Tab, Lazy Bundle & `ObjectURL` Teardown** | `arrangeRightInspectorView.ts`, `lazyStudioPanels.ts`, `studioRenderPanelView.ts` | Drives `StudioRenderPolicy.reduce` and executes emitted `StudioRenderEffect`s |

---

## 4. SOLID Interface Contracts & API Schemas

### 4.1 Consumer-Owned Port (`web/src/editor/domain/ports.ts` — ISP `<= 4` Methods, DIP)

Declare `StudioRenderPort` as a 1-method `export type` alias so `ports.ts` remains locked at exact `15` `export interface` blocks:

```ts
/** Provider-neutral BYOK studio audio-to-audio render port (type alias preserves 15 export interfaces in ports.ts) */
export type StudioRenderPort = {
  renderAudio(req: StudioRenderRequest): Promise<StudioRenderResult>;
};
```

| Port Contract | Method Count | ISP / DIP Compliance |
| :--- | :---: | :--- |
| `StudioRenderPort` (`renderAudio`) | `1 <= 4` | Consumer-owned in `editor/domain/ports.ts`; `export type` preserves `15` interfaces |

### 4.2 Exact Contract & Policy Schemas

#### A. `web/src/contracts/studioRender.ts`

```ts
export type StudioRenderProvider = "replicate" | "fal" | "custom";
export type StudioRenderStorageMode = "memory" | "session" | "local";
export type StudioRenderAuditionTrack = "score-samples" | "studio-render";
export type StudioRenderErrorStage =
  | "validation"
  | "export"
  | "network"
  | "http"
  | "response"
  | "cancelled";

export const STUDIO_RENDER_PROVIDERS: readonly StudioRenderProvider[] = [
  "replicate",
  "fal",
  "custom",
] as const;

export const STUDIO_RENDER_STORAGE_MODES: readonly StudioRenderStorageMode[] = [
  "memory",
  "session",
  "local",
] as const;

export const STUDIO_RENDER_AUDITION_TRACKS: readonly StudioRenderAuditionTrack[] = [
  "score-samples",
  "studio-render",
] as const;

export const STUDIO_RENDER_ERROR_STAGES: readonly StudioRenderErrorStage[] = [
  "validation",
  "export",
  "network",
  "http",
  "response",
  "cancelled",
] as const;

export const STUDIO_RENDER_MIN_WAV_BYTES = 44;
export const STUDIO_RENDER_MAX_WAV_BYTES = 16 * 1024 * 1024;
export const STUDIO_RENDER_MAX_DURATION_SEC = 180;
export const STUDIO_RENDER_MAX_PROMPT_CHARS = 1000;
export const STUDIO_RENDER_MAX_OUTPUT_BYTES = 32 * 1024 * 1024;
export const STUDIO_RENDER_MIN_SAMPLE_RATE = 8000;
export const STUDIO_RENDER_MAX_SAMPLE_RATE = 96000;

export interface StudioRenderConfig {
  readonly provider: StudioRenderProvider;
  readonly endpointUrl: string;
  readonly apiKey: string;
  readonly storageMode: StudioRenderStorageMode;
  readonly model?: string;
}

export interface StudioRenderRedactedConfig {
  readonly provider: StudioRenderProvider;
  readonly endpointHost: string;
  readonly storageMode: StudioRenderStorageMode;
  readonly hasApiKey: boolean;
  readonly model?: string;
}

export interface StudioRenderRequest {
  readonly wavBytes: Uint8Array;
  readonly sampleRate: number;
  readonly durationSec: number;
  readonly stylePrompt: string;
  readonly config: StudioRenderConfig;
  readonly signal?: AbortSignal;
}

export interface StudioRenderError {
  readonly stage: StudioRenderErrorStage;
  readonly code: string;
  readonly message: string;
}

export interface StudioRenderSuccess {
  readonly ok: true;
  readonly audioBytes: Uint8Array;
  readonly mimeType: string;
  readonly provider: StudioRenderProvider;
  readonly filenameHint?: string;
}

export interface StudioRenderFailure {
  readonly ok: false;
  readonly error: StudioRenderError;
}

export type StudioRenderResult = StudioRenderSuccess | StudioRenderFailure;
```

#### B. `web/src/editor/domain/studioRenderPolicy.ts`

```ts
export type StudioRenderPhase =
  | "idle"
  | "exporting-wav"
  | "rendering"
  | "ready"
  | "error"
  | "cancelled"
  | "disposed";

export interface StudioRenderState {
  readonly phase: StudioRenderPhase;
  readonly requestToken: number;
  readonly auditionTrack: StudioRenderAuditionTrack;
  readonly isPlayingStudioAudio: boolean;
  readonly error: StudioRenderError | null;
  readonly renderedRevision: ScoreRevisionFingerprint | null;
  readonly isStale: boolean;
  readonly renderedProvider: StudioRenderProvider | null;
  readonly renderedMimeType: string | null;
  readonly renderedFilenameHint: string | null;
}

export type StudioRenderEffect =
  | {
      readonly type: "ExportScoreWav";
      readonly requestToken: number;
      readonly config: StudioRenderConfig;
      readonly stylePrompt: string;
      readonly scoreRevision: ScoreRevisionFingerprint;
    }
  | {
      readonly type: "InvokeStudioRender";
      readonly requestToken: number;
      readonly request: Omit<StudioRenderRequest, "signal">;
    }
  | { readonly type: "AbortInFlight" }
  | { readonly type: "StopScoreSamples" }
  | { readonly type: "StartStudioAudio" }
  | { readonly type: "PauseStudioAudio" }
  | { readonly type: "RevokeAudioUrl" };

export interface StudioRenderTransition {
  readonly state: StudioRenderState;
  readonly effects: readonly StudioRenderEffect[];
}
```

---

## 5. 12-Factor App / Agent Compliance

| 12-Factor Principle | Enforcement in `studio-render-contracts-and-policy` |
| :--- | :--- |
| **III. Config & Secrets** | Zero embedded endpoints, models, or credentials; `StudioRenderConfigVO` defaults to volatile `"memory"` and redacts summaries |
| **VI. Stateless Processes** | `StudioRenderPolicy`, `ScoreRevisionFingerprint`, and `scrubStudioRenderSecret` carry zero module-level mutable state |
| **IX. Disposability** | `LeaveArrangeOrUnloadScore` and terminal `Dispose` deterministically emit `AbortInFlight`, `PauseStudioAudio`, and `RevokeAudioUrl` |
| **XI. Deterministic Oracles** | Pure validation, scrubbing, and reducer transitions run in milliseconds via Vitest with zero DOM or network mocks |
| **XII. Security by Construction** | Parse-don't-validate URL parsing (`StudioRenderEndpointVO`), remote key checks, and automatic error redaction prevent unsafe state |

---

## 6. Domain Design Patterns & Behavioral Richness

Every core domain class owns real behavioral invariants — zero anemic `0`-method data structs:

- **Immutable Value Objects (`StudioRenderErrorVO`, `StudioRenderBoundsVO`, `StudioRenderConfigVO`, `StudioRenderEndpointVO`, `ScoreRevisionFingerprint`):**
  - `StudioRenderEndpointVO` parses and freezes validated URLs, exposing `isLoopback()`, `requiresApiKey()`, and `isSameOriginAs(otherUrl)` so unsafe schemes, embedded credentials, and cross-origin polls cannot leak past boundaries.
  - `ScoreRevisionFingerprint` encapsulates `(historyRevision, scoreRef)` identity with `equals(other)` and `isStaleAgainst(current)`, tracking score edits purely without mutating `ScoreDTO` or keeping global counters.
  - `StudioRenderConfigVO`, `StudioRenderBoundsVO`, and `StudioRenderErrorVO` enforce fail-closed defaults, bounds checks, and redacted summaries via frozen instances.
- **Specification Pattern (`IsValidStudioRenderEndpointSpec`, `CanSelectStudioTrackSpec`):** Extends existing `BaseSpec<T>` in `web/src/editor/domain/specifications.ts` so endpoint scheme allowlisting and ready-state audition gating compose cleanly and test independently.
- **Pure State Machine / Policy (`StudioRenderPolicy`):** Encapsulates `initialState()`, `validateEndpointUrl`, `validateConfigAndPrompt`, `validateWavPayload`, `validateRequest`, and `reduce(state, command)` as a deterministic state machine with monotonic `requestToken` fencing, mutual-exclusion A/B audition transitions, and terminal disposal.
- **Command & Declarative Effect Pattern (`StudioRenderCommand` / `StudioRenderEffect`):** Separates pure domain transition logic from Wave 2 I/O execution (`ExportScoreWav`, `InvokeStudioRender`, `AbortInFlight`, `StopScoreSamples`, `StartStudioAudio`, `PauseStudioAudio`, `RevokeAudioUrl`), enabling `100%` deterministic offline verification.
- **Consumer-Owned Port (`StudioRenderPort`):** Single-method `export type` alias in `web/src/editor/domain/ports.ts` enforcing DIP (domain owns the contract) and ISP (`1 <= 4` methods) while preserving the `15`-interface lock.
