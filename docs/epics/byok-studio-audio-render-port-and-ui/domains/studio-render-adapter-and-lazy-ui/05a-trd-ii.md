# 05a. TRD II — Domain & Essential Complexity Design (`studio-render-adapter-and-lazy-ui`)

> **Epic:** `byok-studio-audio-render-port-and-ui` (`jiwa` — Goal `byok-studio-audio-render-and-desktop-sustainability`, Vertical Epic 1 of 2)  
> **Bounded Domain:** `studio-render-adapter-and-lazy-ui` (Execution Wave 2 — merges after Wave 1 `studio-render-contracts-and-policy`)  
> **Upstream Gates Verified:** `01-destination-document.md`, `02b-epic-prd.md`, `03c-test-fixtures.md`, `04a-trd-i-c4.md` (approved by human; `04b-arch-amendment.md` not required)  
> **Owner:** `tech-lead-domain` (`studio-render-adapter-and-lazy-ui`)  
> **State Diagram:** `state_diagram_needed: true` — paired [05a-studio-render-adapter-and-lazy-ui-state.excalidraw](../../diagrams/05a-studio-render-adapter-and-lazy-ui-state.excalidraw) and `.excalidraw.svg`  
> **Ontology Law:** `docs/ontology.cue` (read-only law; `web_editor` imports strictly from `web_contracts` and sibling editor modules)

---

## In Three Sentences

Wave 1 establishes provider-neutral studio render contracts, a single-method render port alias, and pure validation and audition policies. This Wave 2 design delivers the browser-local HTTP audio adapter, a ShareSheet-independent offline WAV stem bridge in the editor shell, and a lazy-loaded Arrange-only Studio Render tab inside the right inspector. Musicians gain fail-closed rendering, mutually exclusive A/B auditioning, and local downloads with zero hardcoded keys, zero idle network traffic, and zero DOM nodes in Rehearse or mobile views.

## At-a-Glance Snapshot

| Dimension | Domain Design Decision |
| :--- | :--- |
| **Exclusive Write Paths** | `byokStudioRenderAdapter.ts`, `studioRenderPanelView.ts`, `arrangeRightInspectorView.ts`, `lazyStudioPanels.ts`, `editorShell.ts`, `editor.css`, `byokStudioRender.test.ts` |
| **Provider Wire Framing** | Pure `StudioRenderWireCodec` for `replicate` (`Token`), `fal` (`Key`), and `custom` (`Bearer`) with `8 KiB` chunked base64 |
| **Red-Team Defenses** | Exact same-origin polling (`<= 12`), stripped `Authorization` on CDN fetch, `32 MiB` cap, audio MIME/magic allowlist, universal key scrubbing |
| **Stem Export Bridge** | ShareSheet-independent `EditorShell` helper (`22.05 kHz` full mix); `stemBusyTarget = "studio-render"` held locally only |
| **Lazy Bundle & Airgap** | Dynamic `import()` inside `loadArrangeBundle()` (exact `7` slots, `<= 500` LOC, `0` `vite.config.ts` edits); `0` DOM in Rehearse or `< 1024px` |
| **Oracle & Build Exit** | Vitest green, Vite build within entry budget, `bizwf ontology check` clean, goal oracle `>= 50.0%` (`3/6` checks) |

---

## Worked Example (Rendering *Ode to Joy* in Desktop Arrange with Mutual-Exclusion A/B Audition)

Trace choir arranger Maya on desktop (`1440x900`) and singer Tika on mobile (`390x844`):

1. **Lazy Arrange Activation:** Maya opens *Ode to Joy* in desktop Arrange and clicks `Studio Render` (`[data-testid="inspector-tab-studio-render"]`) in the `276px` right inspector. Clicking the tab dispatches `CloseTimbrePanel` to close any open Timbre drawer while dynamically loaded `StudioRenderPanelView` and `ByokStudioRenderAdapter` stay completely absent on Studio Home and Rehearse cold boot.
2. **Memory-Default Vault & Pre-Flight Failure:** Maya leaves storage on its default `Memory only` (`0` writes to `sessionStorage` or `localStorage`), picks `Replicate`, enters `"https://render.example.test/v1/predictions"`, enters `"test-byok-key-9f8e7d6c"`, and clicks `Render Studio Audio` with an empty prompt. Wave 1 `StudioRenderPolicy` fails closed immediately (`0` WAV exports, `0` network fetches) and renders redacted inline feedback via `.textContent`.
3. **ShareSheet-Free WAV Export & Hardened Wire Request:** Maya enters `"Warm cathedral chamber choir with subtle hall reverb and legato phrasing"` and clicks `Render Studio Audio` again without ever opening the Share Sheet. `EditorShell` locks `stemBusyTarget = "studio-render"` strictly during local `22.05 kHz` full-mix WAV rendering, releases the lock in `finally`, and passes the WAV bytes to `ByokStudioRenderAdapter`, which sends header-only `Authorization: Token ...`, `credentials: "omit"`, `referrerPolicy: "no-referrer"`, and `AbortSignal`.
4. **Same-Origin Polling & Stripped CDN Download:** The endpoint returns a pending prediction on the same origin; the adapter polls once with `Authorization`, receives a CDN audio URL, fetches the audio with **zero** `Authorization` header, verifies `<= 32 MiB` and `RIFF/WAVE` magic bytes, and returns `{ ok: true, audioBytes, mimeType }`.
5. **Mutual-Exclusion A/B Audition, Staleness & Mobile Airgap:** Maya plays `Studio Render`, which dispatches `StopRequested` and stops `PlaybackControlPort` before calling `audio.play()`. Clicking `Score Samples` pauses `<audio>` before score playback starts. Editing bar `4` bumps `snap.history.revision`, surfacing `[data-testid="studio-render-stale-badge"]` (`"Score changed"`) while keeping prior audio playable and downloadable via `BrowserFilePort`. Meanwhile, Tika opens the score on `390x844` mobile or switches to Rehearse: `studioTabActive` resets, studio audio pauses, and `StudioRenderPanelView` clears to `0` child DOM nodes.

---

## 1. First-Principles Domain Invariants

Three deterministic state machines govern Wave 2's wire codec, panel pipeline, and A/B audition airgap before any CSS or DOM wiring detail is chosen:

```text
SD-1 (Wire & Polling):   (AdapterIdle, StudioRenderRequest) -> Validate -> POST -> Poll(<=12, same-origin) -> Decode/CDN(<=32 MiB, audio MIME/magic) -> Result
SD-2 (Panel & Vault):    (PanelState, Export/Render/Cancel/Edit/ClearKey/Dispose) -> (PanelState', SingleFlightAbort + SingleObjectURL + VaultAction)
SD-3 (A/B & Airgap):     (Posture x Viewport x Track, PlayScore/PlayStudio/Hide/Leave) -> MutuallyExclusiveAudio + 0-DOM Airgap
```

![Layer-3 Domain & Adapter State Machines](../../diagrams/05a-studio-render-adapter-and-lazy-ui-state.excalidraw.svg)

*Canonical editable Excalidraw source: [05a-studio-render-adapter-and-lazy-ui-state.excalidraw](../../diagrams/05a-studio-render-adapter-and-lazy-ui-state.excalidraw)*

### 1.1 Irreducible Domain Truths

1. **Zero Idle Network & Fail-Closed Pre-Flight (`AC-4`):** Constructing `ByokStudioRenderAdapter` performs `0` network calls. Calling `renderAudio(req)` validates `req` through Wave 1's `StudioRenderPolicy.validateRequest(req)` and checks `req.signal?.aborted` before touching `fetch`, failing closed with `0` network calls on invalid prompts, unsafe URLs, missing remote keys, or out-of-bounds WAV payloads.
2. **Strict Header-Only Auth, Same-Origin Polling & Stripped CDN Fetches (`AC-4`, `AC-5`):** Every primary `fetch` sends `credentials: "omit"`, `referrerPolicy: "no-referrer"`, header-only auth (`Token` / `Key` / `Bearer`), and `signal: req.signal`, never placing keys in query parameters or JSON bodies. Replicate `urls.get` polling requires exact origin equality (`new URL(pollUrl).origin === endpointOrigin`) and caps at `<= 12` abortable retries (`ErrAsyncStillPending`). Secondary audio asset downloads validate `https:` or loopback `http:` (zero embedded credentials) and strip `Authorization` completely so user keys never leak to third-party CDNs.
3. **Bounded Memory & Anti-XSS Output Validation (`AC-4`, `AC-5`):** Input WAV encoding uses `8 KiB` chunked base64 slices to avoid call-stack overflows above `64 KiB`. Output decoding checks `<= 32 MiB` (`STUDIO_RENDER_MAX_OUTPUT_BYTES`) **before** allocating decoded base64 buffers and cumulatively while streaming `response.body`, rejects `0`-byte responses, and accepts only allowlisted `audio/*` MIME types or verified magic bytes (`RIFF....WAVE`, `ID3` / MP3 sync, `OggS`, `fLaC`), explicitly rejecting `text/html` and `image/svg+xml`.
4. **Universal Secret Scrubbing (`AC-6`):** Every error string returned by `ByokStudioRenderAdapter` or rendered by `StudioRenderPanelView` passes through Wave 1's `scrubStudioRenderSecret(text, apiKey)`, eliminating raw keys, URL-encoded keys, and echoed `Authorization:` headers across HTTP bodies, status text, `TypeError` network failures, provider error fields, and secondary CDN errors.
5. **ShareSheet-Independent Export & Short Local Lock (`AC-7`):** `EditorShell.exportFullScoreWavForStudioRender()` resolves `loadStemExporter()` and `ensureCachedPlan()` directly without requiring `shareSheetSlot`, preserves `rehearsal.stagePositions`, `rehearsal.loopBracket`, and `rehearsal.tempoTrainer` at `22050 Hz`, never triggers a file download for the intermediate WAV, holds `stemBusyTarget = "studio-render"` strictly around local WAV synthesis (released in `finally` before any remote fetch), leaves `stemStatusText` untouched, and checks `this.disposed` after every `await`.
6. **Zero `vite.config.ts` Edits, Locked `7` Slots & `<= 500` LOC Budget (`AC-8`):** `studioRenderPanelView.ts` and `byokStudioRenderAdapter.ts` load dynamically inside `LazyStudioPanels.loadArrangeBundle()`. `LazyPanelSlotName` and `LazyPanelLoaderMap` stay locked at exact `7` slots, `lazyStudioPanels.ts` remains `<= 500` LOC, `ports.ts` stays at `15` exported interfaces, and `editorSession.ts` remains untouched at `493` LOC.
7. **Memory-Default Vault, Zero-`innerHTML` & Keyboard Safety (`AC-9`):** Credentials default strictly to `"memory"` (`0` web storage writes) under isolated key `"jiwa.studioRender.config.v1"`. Mode switches remove prior storage entries immediately; `Clear Key` wipes memory, `sessionStorage`, and `localStorage` and resets the `autocomplete="off"` password input. Every DOM node in `studioRenderPanelView.ts` is built via `document.createElement` with text assigned strictly via `.textContent` or `.value` (zero `innerHTML` or `insertAdjacentHTML`).
8. **Strict Bidirectional A/B Mutual Exclusion, Single `ObjectURL` & `0`-DOM Airgap (`AC-8`, `AC-10`):** `Score Samples` and `Studio Render` never play simultaneously. Starting `Studio Render` stops `Score Samples` first; `StartPlayback`, `SyncGhostAuditionTrack`, `VisibilityHidden`, score load/unload, leaving Arrange, or `dispose()` pauses `Studio Render`. At most one `AbortController` and one `ObjectURL` exist at a time, revoked deterministically on replacement or `dispose()`. In Rehearse, without a score, or on viewports `< 1024px`, `studioTabActive` resets, audio pauses, and `StudioRenderPanelView` clears its root to `0` child DOM nodes (never reparented to `floatingHost`).

---

## 2. Essential Complexity (Pure Domain Core & Pure Adapter Codecs)

Wave 2 modifies **zero** files inside `web/src/editor/domain/` (`editorSession.ts` stays untouched at `493` LOC; `ports.ts` stays at `15` interfaces; `studioRenderPolicy.ts` is owned by Wave 1). Within Wave 2's adapter modules, all deterministic data transformations are isolated into **zero-DOM, zero-`fetch` pure classes** so they can be verified deterministically without network or DOM flakiness.

### 2.1 Wave 1 Policy Delegation (Zero Duplicated Rules)

Wave 2 consumes Wave 1's merged `web/src/contracts` and `web/src/editor/domain/studioRenderPolicy.ts` as single sources of truth:

- Pre-flight prompt, URL (`https:` or loopback `http:`, no embedded credentials), remote key, and WAV byte/duration bounds delegate directly to `StudioRenderPolicy`.
- Secret redaction delegates directly to `scrubStudioRenderSecret(text, apiKey)` from `studioRenderPolicy.ts`.
- Render phase transitions (`idle` -> `exporting-wav` -> `rendering` -> `ready` | `error` | `cancelled`), monotonic `requestToken` fencing, mutually exclusive `auditionTrack` selection, and score revision staleness (`scoreRevisionFingerprint(snap)`) delegate directly to Wave 1's state machine.

### 2.2 Pure Wire Codec (`StudioRenderWireCodec` in `byokStudioRenderAdapter.ts`)

Zero `fetch`, zero DOM, pure deterministic methods:

- **`encodeWavToBase64DataUri(wavBytes: Uint8Array): string`:** Iterates in `8192`-byte slices (`CHUNKS = 8192`), builds binary string safely without spread arguments (avoiding `RangeError` above `64 KiB`), encodes via `btoa` (or pure fallback if unavailable), and prefixes `"data:audio/wav;base64,"`.
- **`buildPrimaryRequest(req: StudioRenderRequest): BuildRenderRequestResult`:** Calls Wave 1 `StudioRenderPolicy.validateRequest(req)`, builds header-only auth, and freezes `{ url, headers, body, credentials: "omit", referrerPolicy: "no-referrer" }`:

| `req.config.provider` | `Authorization` Header (when `apiKey.trim().length > 0`) | Extra Header | JSON Request Body |
| :--- | :--- | :--- | :--- |
| `"replicate"` | `Token <key>` | `Prefer: wait=60` | `{ input: { prompt, audio: dataUri }, ...(model ? { version: model } : {}) }` |
| `"fal"` | `Key <key>` | — | `{ prompt, audio_url: dataUri, ...(model ? { model } : {}) }` |
| `"custom"` | `Bearer <key>` | — | `{ prompt, audio_data_uri: dataUri, sample_rate, duration_sec, ...(model ? { model } : {}) }` |

- **`parseJsonOutcome(provider: StudioRenderProvider, payload: unknown, apiKey: string): ParsedProviderPayload`:** Purely classifies provider JSON into one of four discriminated variants:
  1. `{ kind: "pending", pollUrl: string }` — Replicate status in `("starting", "processing", "queued")` with string `urls.get`.
  2. `{ kind: "audio-url", url: string, filenameHint?: string }` — Replicate `output` string or first string of `output[]`; Fal `audio.url`, `audio_file.url`, or `output`; Custom `audio_url`, `audio.url`, or `output`.
  3. `{ kind: "audio-base64", base64: string, mimeType: string, filenameHint?: string }` — `audio_base64`, `audioBase64`, or `data:audio/...;base64,...` string in `output` / `audio` / `audio_url`.
  4. `{ kind: "error", error: StudioRenderError }` — Provider failure (`status === "failed" | "canceled"`, `error`, `detail`, or unrecognized shape) with `scrubStudioRenderSecret` applied.
- **`validateSameOriginPollUrl(pollUrl: string, endpointUrl: string): StudioRenderError | null`:** Parses both with `new URL(...)`, runs Wave 1 URL validation (no embedded credentials, valid scheme), and enforces `parsedPoll.origin === parsedEndpoint.origin` (`ErrPollCrossOrigin` on mismatch).
- **`validateSecondaryAudioUrl(assetUrl: string): StudioRenderError | null`:** Validates `https:` or loopback `http:` and rejects embedded `username`/`password` (`ErrUnsafeAudioUrl`).
- **`decodeBoundedBase64Audio(base64: string, maxBytes: number): DecodeAudioResult`:** Strips whitespace, checks exact decoded byte length `Math.floor((cleanLen * 3) / 4) - padding <= maxBytes` **before** decoding or allocating (`ErrOutputTooLarge`), and rejects empty outputs (`ErrEmptyAudioOutput`).
- **`verifyAudioBytesAndMime(bytes: Uint8Array, rawContentType: string): VerifiedAudioResult`:**
  - Rejects `bytes.byteLength === 0` (`ErrEmptyAudioOutput`) and `bytes.byteLength > STUDIO_RENDER_MAX_OUTPUT_BYTES` (`ErrOutputTooLarge`).
  - Parses MIME base (`rawContentType.split(";")[0].trim().toLowerCase()`).
  - Explicitly rejects dangerous/non-audio MIME types (`text/html`, `image/svg+xml`, `application/javascript`, `text/javascript`, `application/xhtml+xml`, `text/plain`, `application/json`).
  - Sniffs audio magic bytes (`RIFF....WAVE` -> `audio/wav`, `ID3` or `0xFF (b1 & 0xE0) === 0xE0` -> `audio/mpeg`, `OggS` -> `audio/ogg`, `fLaC` -> `audio/flac`).
  - Accepts allowlisted `audio/*` MIME types (`audio/wav`, `audio/x-wav`, `audio/wave`, `audio/mpeg`, `audio/mp3`, `audio/ogg`, `audio/flac`, `audio/mp4`, `audio/aac`, `audio/webm`) when non-empty and not disguising HTML/SVG (`<!doctype`, `<html`, `<svg`, `<script`), or accepts `application/octet-stream` / missing MIME strictly when magic-byte sniffing succeeds.
- **`mapFetchError` / `mapHttpError`:** Maps `AbortError` -> `{ stage: "cancelled", code: "ErrRenderCancelled", ... }`, `TypeError` -> `{ stage: "network", code: "ErrRenderCorsOrOffline", ... }`, HTTP `>= 400` -> `{ stage: "http", code: "ErrRenderHttp", ... }`, always scrubbed via `scrubStudioRenderSecret`.

### 2.3 Pure Presentation & Vault Value Objects (`studioRenderPanelView.ts`)

- **`StudioRenderPanelViewModel`:** Zero-DOM immutable snapshot projection computing:
  - `visible = snap.posture === "arrange" && snap.score !== null && viewportWidth >= 1024`
  - `scoreRevisionFingerprint = snap.score ? `${snap.history.revision}:${scoreIdentityId}` : ""` (using a `WeakMap<ScoreDTO, number>` for stable per-score-object identity alongside `snap.history.revision` so reloading a different score at the same revision also registers as stale)
  - `statusText`, `isBusy`, `canRender`, `canAuditionStudio`, `isStale`, `downloadFilename` (sanitized slug + extension derived from `mimeType`: `.wav`, `.mp3`, `.ogg`, `.flac`).
- **`StudioRenderVault`:** Encapsulated browser-local credential store isolated under key `"jiwa.studioRender.config.v1"` (separate from Agent Studio's `"jiwa.byok.config.v1"`):
  - Defaults `storageMode` strictly to `"memory"` with `0` storage writes on construction (unless an existing opted-in `session` or `local` entry is explicitly present).
  - `updateConfig(patch)` removes the prior storage slot immediately on mode change (`session -> memory`, `local -> memory`, `session <-> local`) and persists only when `storageMode !== "memory"`.
  - `clearKey()` wipes `apiKey = ""` in memory and calls `removeItem("jiwa.studioRender.config.v1")` on both `sessionStorage` and `localStorage` inside guarded `try/catch` blocks.

---

## 3. Accidental Complexity (Adapters / Infrastructure)

All browser `fetch`, streaming readers, `HTMLAudioElement`, `URL.createObjectURL`, DOM elements, CSS styling, and `EditorShell` wiring stay cleanly isolated in Wave 2's adapter files.

### 3.1 `ByokStudioRenderAdapter` (`web/src/editor/adapters/byokStudioRenderAdapter.ts`)

Implements Wave 1's `StudioRenderPort` (`<= 380` LOC, flat guard clauses, every method `<= 50` LOC):

- **Constructor:** `public constructor(fetchImpl?: typeof fetch)` — stores `fetchImpl` lazily; performs `0` network calls.
- **`renderAudio(req: StudioRenderRequest): Promise<StudioRenderResult>`:**
  1. Check `if (req.signal?.aborted)` immediately -> return `{ ok: false, error: { stage: "cancelled", code: "ErrRenderCancelled", message: "Studio render was cancelled." } }` (`0` fetches).
  2. Call `StudioRenderWireCodec.buildPrimaryRequest(req)`; if `!built.ok`, return `{ ok: false, error: built.error }` (`0` fetches).
  3. Issue primary `POST` via `fetchImpl(url, { method: "POST", headers, body, credentials: "omit", referrerPolicy: "no-referrer", signal: req.signal })`.
  4. Handle non-OK HTTP responses via `readBoundedText(response, 4096)` + `mapHttpError(..., req.config.apiKey)`.
  5. Inspect `Content-Type`:
     - If binary/audio (`audio/*` or `application/octet-stream`): stream-read via `readBoundedBytes(response, STUDIO_RENDER_MAX_OUTPUT_BYTES)` and validate via `verifyAudioBytesAndMime`.
     - Otherwise parse JSON (guarding size/parse errors with secret scrubbing) and dispatch `StudioRenderWireCodec.parseJsonOutcome(...)`.
  6. **Bounded Replicate same-origin polling (`pollUntilComplete`):** Loop at most `STUDIO_RENDER_MAX_POLLS = 12` times:
     - Validate exact same origin via `validateSameOriginPollUrl(pollUrl, built.request.url)` before every poll.
     - Abort-aware wait (`waitWithAbort(pollDelayMs, req.signal)` — injectable `pollDelayMs` defaulting to `500ms`, `0ms` in unit tests so tests run instantaneously).
     - `GET pollUrl` with `Authorization` header (same origin verified), `credentials: "omit"`, `referrerPolicy: "no-referrer"`, `signal: req.signal`.
     - Exhausting `12` polls returns `{ ok: false, error: { stage: "response", code: "ErrAsyncStillPending", message: "Studio render is still processing after 12 status checks. Retry shortly." } }`.
  7. **Stripped secondary CDN audio fetch (`fetchAudioAsset`):**
     - Validate `validateSecondaryAudioUrl(assetUrl)` (`https:` or loopback `http:`, no credentials).
     - `GET assetUrl` with **NO `Authorization` header**, `credentials: "omit"`, `referrerPolicy: "no-referrer"`, `signal: req.signal`.
     - Stream-read via `readBoundedBytes(response, STUDIO_RENDER_MAX_OUTPUT_BYTES)`: cancels `reader.cancel()` immediately if cumulative chunk length exceeds `32 MiB` (`ErrOutputTooLarge`), or reads `arrayBuffer()` fallback when `response.body` is null (checking `byteLength <= 32 MiB`).
     - Verify MIME + magic bytes via `verifyAudioBytesAndMime`.

### 3.2 `StudioRenderPanelView` (`web/src/editor/adapters/studioRenderPanelView.ts`)

Lazy-loaded Arrange-only inspector panel (`<= 460` LOC, zero `innerHTML` / `insertAdjacentHTML`):

- **DOM Construction & Required `data-testid` Surface:**
  - Root `<section class="jiwa-studio-render-panel" data-testid="studio-render-panel" aria-label="Studio Audio Render">` containing a single mountable body container (`this.bodyEl`) built exclusively via `document.createElement` + `.textContent` / `.value`.
  - When `!vm.visible` (Rehearse, `score === null`, or viewport `< 1024px`): sets `this.root.hidden = true`, pauses audio, aborts any in-flight request (on posture leave / score unload), and calls `this.root.replaceChildren()` so `this.root.children.length === 0`.
  - Controls and exact `data-testid` contract:
    - Provider `<select data-testid="studio-render-provider">` (`replicate`, `fal`, `custom`) — updates placeholder hint cleanly without hardcoding secrets.
    - Endpoint `<input type="url" data-testid="studio-render-endpoint" autocomplete="off">`.
    - API key `<input type="password" data-testid="studio-render-key" autocomplete="off">`.
    - Storage `<select data-testid="studio-render-storage">` (`memory` default: `"Memory only"`, `session`: `"This tab (session)"`, `local`: `"Remember locally"`).
    - Clear button `<button data-testid="studio-render-clear-key-btn">` (`"Clear Key"`).
    - Prompt `<textarea data-testid="studio-render-prompt" rows="3">`.
    - Render button `<button data-testid="studio-render-btn">` (`"Render Studio Audio"`).
    - Cancel button `<button data-testid="studio-render-cancel-btn">` (`"Cancel"`, hidden unless busy).
    - Status `<p data-testid="studio-render-status" role="status" aria-live="polite">`.
    - Inline error `<p data-testid="studio-render-error" role="alert" aria-live="assertive">`.
    - Stale badge `<span data-testid="studio-render-stale-badge">` (`"Score changed"`, hidden unless `isStale`).
    - A/B switcher buttons `<button data-testid="studio-render-track-score">` (`"Score Samples"`) and `<button data-testid="studio-render-track-studio">` (`"Studio Render"`, disabled until audio ready), with `aria-pressed`.
    - Play/Pause button `<button data-testid="studio-render-play-btn">` (`"Play"` / `"Pause"`).
    - Download button `<button data-testid="studio-render-download-btn">` (`"Download Audio"`, disabled until audio ready).
- **Single-Flight Render Pipeline (`handleRenderClick`):**
  1. Run pre-flight config & prompt validation via Wave 1 `StudioRenderPolicy` before exporting WAV. If invalid, transition policy state to `error` and render scrubbed `.textContent` immediately (`0` stem exports, `0` fetches).
  2. Abort any prior `AbortController`, capture monotonic `token`, create fresh `AbortController`, and advance policy state to `"exporting-wav"` (`"Exporting Score WAV..."`).
  3. Await `deps.exportFullScoreWav()`. If `this.disposed`, aborted, or `token` is stale, stop silently. On export error, transition policy state to `error` (`stage: "export"`).
  4. Validate exported WAV bytes & duration via Wave 1 `StudioRenderPolicy`; if oversized (`> 16 MiB` or `> 180s`), fail closed before any network call.
  5. Advance policy state to `"rendering"` (`"Rendering Studio Audio..."`) and await `deps.renderPort.renderAudio({ wavBytes, sampleRate, durationSec, stylePrompt, config, signal })`.
  6. If `this.disposed` or `token` is stale, discard cleanly. On `{ ok: false }`, transition to `"cancelled"` (if `stage === "cancelled"`) or `"error"` with scrubbed error message.
  7. On `{ ok: true }`: replace `StudioRenderAuditionController` audio payload (revoking previous `ObjectURL`, creating exactly one new `ObjectURL` from `new Blob([audioBytes], { type: mimeType })`, retaining raw `audioBytes` for download), record current `scoreRevisionFingerprint`, transition to `"ready"` (`"Studio Audio Ready"`), and enable `Studio Render` track + download.
- **Mutual-Exclusion A/B Audition (`StudioRenderAuditionController`):**
  - Selecting `"studio-render"` while `Score Samples` is playing (or clicking Play on `"studio-render"`): calls `deps.stopScorePlayback()` **before** `audio.play()`.
  - Selecting `"score-samples"` while `Studio Render` is playing (or clicking Play on `"score-samples"`): calls `pauseStudioAudio()` **before** starting score playback (`deps.startScorePlayback()`).
  - `pauseAudio()` pauses `<audio>` and resets `playing = false` idempotently (called by `LazyStudioPanels.pauseStudioRenderAudio()` on `StartPlayback`, `SyncGhostAuditionTrack`, `VisibilityHidden`, score load/unload, leaving Arrange, and `dispose()`).
  - `ended` listener on `<audio>` resets play state cleanly to Stopped.
  - `dispose()` aborts any in-flight `AbortController`, pauses `<audio>`, revokes active `ObjectURL`, detaches audio listeners, clears raw bytes, and clears root children.

### 3.3 Backward-Compatible 3rd Tab in `ArrangeRightInspectorView` (`arrangeRightInspectorView.ts`)

Preserve `ArrangeRightInspectorViewModel` completely unchanged (`activeTab: "rules" | "sound"` driven by `snap.timbrePanelOpen`) so `arrangeErgonomicsViews.test.ts` remains `100%` green:

- Extend `ArrangeRightInspectorDeps` with optional `readonly studioRenderPanel?: DockableStudioRenderPanel | null;` and `readonly getViewportWidth?: () => number;`.
- Add `private studioTabBtn: HTMLButtonElement | null = null;`, `private studioSlot: HTMLDivElement | null = null;`, `private studioTabActive = false;`, and `private lastTimbreOpen = false;`.
- When `studioRenderPanel` is provided (or attached via `attachStudioRenderPanel(panel)`):
  - Render 3rd tab button `data-testid="inspector-tab-studio-render"`, label `"Studio Render"`, `title="Studio Render"`.
  - Add `title="Rules & Lint"` and `title="Sound & Timbre"` on existing tabs for clean `276px` ellipsis tooltips.
  - Clicking `Studio Render` sets `this.studioTabActive = true`, dispatches `{ type: "CloseTimbrePanel" }` if `timbrePanelOpen` was true, and re-renders active tab visibility immediately.
  - Clicking `Rules & Lint` or `Sound & Timbre` sets `this.studioTabActive = false`.
  - If external `timbre-trigger` transitions `snap.timbrePanelOpen` from `false` to `true`, automatically clear `this.studioTabActive = false` so Sound & Timbre takes focus cleanly.
  - When `!vm.visible` or `viewportWidth < 1024`: reset `this.studioTabActive = false`, pause `studioRenderPanel.pauseAudio()`, hide `studioTabBtn` and `studioSlot`, and call `studioRenderPanel.render(snap)` (which clears children to `0` DOM nodes). **Never** reparent `studioRenderPanel.root` to `floatingHost`.

### 3.4 `LazyStudioPanels` (`lazyStudioPanels.ts` — Exact `7` Slots & `<= 500` LOC)

- Keep `LazyPanelSlotName` and `LazyPanelLoaderMap` locked at **exact `7` slots** (`arrange`, `agentModal`, `timbrePanel`, `shareSheet`, `commandPalette`, `shortcutModal`, `emptyPreset`).
- Add optional callbacks on `LazyStudioPanelsDeps`:
  - `readonly studioRenderPort?: StudioRenderPort;`
  - `readonly exportStudioRenderWav?: () => Promise<StemExportResult>;`
  - `readonly stopScorePlayback?: () => void;`
  - `readonly startScorePlayback?: () => void;`
  - `readonly downloadAudioFile?: (filename: string, bytes: Uint8Array, mimeType: string) => void;`
- Inside `loadArrangeBundle()`:
  - Dynamically import `./studioRenderPanelView` and (only when `!this.deps.studioRenderPort`) `./byokStudioRenderAdapter` via `Promise.all([...])` — Rollup automatically splits them into async chunks with **zero** `vite.config.ts` edits.
  - Instantiate `StudioRenderPanelView` and pass it into `ArrangeRightInspectorView({ ..., studioRenderPanel })` and expose optional `readonly studioRenderPanel?: DockableStudioRenderPanel;` on `ArrangePanelBundle`.
- Add `public pauseStudioRenderAudio(): void { this.arrangeSlot.get()?.studioRenderPanel?.pauseAudio(); }`.
- In `dispose()`: call `this.arrangeSlot.get()?.studioRenderPanel?.dispose()` before marking slots disposed.
- **Line-count discipline (`497/500` LOC currently):** Compact verbose multi-line signatures/lists inside `lazyStudioPanels.ts` without changing behavior so the final file stays strictly **`<= 500` LOC** (`target <= 490 LOC`).

### 3.5 `EditorShell` Direct Stem Bridge & Mutual Exclusion (`editorShell.ts`)

- Add `readonly studioRenderPort?: StudioRenderPort;` to `EditorShellDeps` (optional; zero changes to `web/src/main.ts` required because `LazyStudioPanels` lazily instantiates `ByokStudioRenderAdapter` when omitted).
- Add `private async exportFullScoreWavForStudioRender(): Promise<StemExportResult>`:
  1. Guard `if (this.disposed) throw new Error("Editor has been disposed.");`
  2. Guard `const snap = this.session.snapshot(); if (!snap.score) throw new Error("Open or create a score before rendering studio audio.");`
  3. Guard `if (!this.resolvedStemExporter && !this.deps.loadStemExporter) throw new Error("Offline WAV stem exporter is unavailable.");`
  4. Guard `if (this.stemBusyTarget !== null) throw new Error("Another audio export is already in progress.");`
  5. Acquire `this.stemBusyTarget = "studio-render"` (do **not** mutate `this.stemStatusText`).
  6. Inside `try`: resolve `const exporter = this.resolvedStemExporter ?? await this.deps.loadStemExporter!();` -> check `if (this.disposed) throw new Error("Editor has been disposed.");` -> cache `this.resolvedStemExporter = exporter;` -> re-read latest `const cur = this.session.snapshot();` -> verify `cur.score` -> compile `const plan = this.ensureCachedPlan();` -> build full-mix `StemExportRequest`:
     ```ts
     const req: StemExportRequest = {
       plan,
       mix: { mode: "full", focusedPartId: null, mutedPartIds: [] },
       loopBracket: cur.rehearsal.loopBracket,
       tempo: cur.rehearsal.tempoTrainer,
       stagePositions: Object.fromEntries(cur.rehearsal.stagePositions.entries()),
       sampleRate: 22050,
     };
     ```
     -> return `exporter.renderStem(req)` (never calls `downloadTextFile`).
  7. Inside `finally`: if `this.stemBusyTarget === "studio-render"`, set `this.stemBusyTarget = null` so the lock is always released **before** any remote HTTP fetch starts.
- Wire callbacks into `new LazyStudioPanels({ ... })`:
  - `studioRenderPort: this.deps.studioRenderPort`
  - `exportStudioRenderWav: () => this.exportFullScoreWavForStudioRender()`
  - `stopScorePlayback: () => { this.dispatch({ type: "StopRequested" }); this.deps.pbCtrl.stop(); }`
  - `startScorePlayback: () => { this.deps.pbCtrl.unlock(); this.dispatch({ type: "PlayToggle" }); }`
  - `downloadAudioFile: (filename, bytes, mimeType) => this.deps.files.downloadTextFile(filename, bytes, mimeType)`
- Call `this.lazyPanels?.pauseStudioRenderAudio()` on:
  - `dispatch(action)` when `action.type === "VisibilityHidden" || action.type === "BootToEmpty" || action.type === "BootSucceeded"`
  - `runEffects` inside `StartPlayback`, `SyncGhostAuditionTrack`, `ConfirmReturnToStudioHome`, `LoadDemo`, `CreateEnsemblePreset`, `HydrateRehearsalLink`, `PickAndLoadJson`, `PickAndImportMusicXml`, and `CommitGhostFullScore`.
  - `dispose()` delegates to `this.lazyPanels?.dispose()`.

### 3.6 Compact `276px` Tab & Panel Styling (`web/src/styles/editor.css`)

- Preserve `--inspector-right-width: 276px`, `.jiwa-header` height (`<= 40px`), and `@media (max-width: 1024px) { .jiwa-right-inspector { display: none; } }`.
- Tighten `.jiwa-inspector-tabs` (`padding: var(--space-1) 6px; gap: 2px;`) and `.jiwa-inspector-tab` (`min-width: 0; padding: var(--space-0) 4px; font-size: var(--text-xs); white-space: nowrap; overflow: hidden; text-overflow: ellipsis;`) so `Rules & Lint`, `Sound & Timbre`, and `Studio Render` fit cleanly in `276px` on a single line without wrapping or horizontal scroll.
- Add concise `.jiwa-studio-render-*` rules matching existing panel tokens (`--surface-panel`, `--border-subtle`, `--ink-primary`, `--text-muted`, `--radius-md`) for field stacks, prompt textarea, primary/cancel buttons, A/B segmented track toggle, inline error alert, and amber stale badge.

---

## 4. SOLID Interface Contracts & API Schemas

Every Wave 2 consumer-owned interface strictly obeys ISP (`<= 4` methods per interface) and DIP (adapter contracts depend on Wave 1's `StudioRenderPort` and `web/src/contracts` DTOs; `ports.ts` stays locked at `15` exported interfaces).

### 4.1 Segregated Adapter Contracts

```ts
// web/src/editor/adapters/arrangeRightInspectorView.ts (3 methods)
export interface DockableStudioRenderPanel {
  readonly root: HTMLElement;
  render(snap: EditorSnapshot): void;
  pauseAudio(): void;
  dispose(): void;
}
```

*(Note: `root` is a readonly property, not a method — `3` behavioral methods: `render`, `pauseAudio`, `dispose`.)*

```ts
// web/src/editor/adapters/studioRenderPanelView.ts (4 methods)
export interface StudioRenderVaultPort {
  readConfig(): StudioRenderConfig;
  updateConfig(patch: Partial<StudioRenderConfig>): StudioRenderConfig;
  clearKey(): void;
}

// web/src/editor/adapters/studioRenderPanelView.ts (4 methods)
export interface StudioRenderAudioElementLike {
  src: string;
  currentTime: number;
  play(): Promise<void> | void;
  pause(): void;
  addEventListener(type: "ended", listener: () => void): void;
  removeEventListener(type: "ended", listener: () => void): void;
}

// web/src/editor/adapters/studioRenderPanelView.ts (callbacks DTO, zero methods on interface)
export interface StudioRenderPanelDeps {
  readonly renderPort: StudioRenderPort;
  readonly exportFullScoreWav: () => Promise<StemExportResult>;
  readonly stopScorePlayback: () => void;
  readonly startScorePlayback?: () => void;
  readonly downloadAudioFile: (filename: string, bytes: Uint8Array, mimeType: string) => void;
  readonly getViewportWidth?: () => number;
  readonly createAudioElement?: () => StudioRenderAudioElementLike;
  readonly createObjectUrl?: (blob: Blob) => string;
  readonly revokeObjectUrl?: (url: string) => void;
}
```

### 4.2 Interface Method-Count & Ontology Audit

| Interface / Type | Location | Methods | SOLID / Ontology Role |
| :--- | :--- | :---: | :--- |
| **`StudioRenderPort`** (type alias) | `web/src/editor/domain/ports.ts` (Wave 1) | `1` | Domain-owned DIP render port (`15` interfaces preserved) |
| **`DockableStudioRenderPanel`** | `web/src/editor/adapters/arrangeRightInspectorView.ts` | `3` | Segregated inspector-to-panel lifecycle & pause contract |
| **`StudioRenderVaultPort`** | `web/src/editor/adapters/studioRenderPanelView.ts` | `3` | Segregated browser-local credential store contract |
| **`StudioRenderAudioElementLike`** | `web/src/editor/adapters/studioRenderPanelView.ts` | `4` | Narrow testable audio playback primitive (`HTMLAudioElement` subset) |

---

## 5. 12-Factor App / Agent Compliance

| 12-Factor Principle | Wave 2 Implementation |
| :--- | :--- |
| **II. Dependencies** | Zero new npm or Go dependencies; uses native `fetch`, `AbortController`, `Blob`, `HTMLAudioElement`, and existing `StemExportPort` |
| **III. Config** | All endpoints, models, and keys are user-supplied browser-local runtime inputs (`memory` vault default, zero hardcoded credentials or cloud URLs in `ports.ts`/`contracts/`) |
| **VI. Stateless Processes** | `StudioRenderWireCodec` and `StudioRenderPanelViewModel` are 100% pure, deterministic, and side-effect free |
| **IX. Disposability** | `dispose()`, cancel, score unload, and posture leave deterministically abort `AbortController`, pause `<audio>`, revoke `ObjectURL`, and release `stemBusyTarget` in `finally` |
| **XI. Logs & Feedback** | Actionable inline feedback via `role="status"` / `role="alert"` (`.textContent` only) with universal `scrubStudioRenderSecret` redaction |
| **XII. Admin / Verification** | Deterministic Vitest unit suite (`byokStudioRender.test.ts`), Vite build check, `bizwf ontology check`, and frozen `goal-byok-studio-and-sustainability-oracle.sh` (`>= 50.0%`) |

---

## 6. Domain Design Patterns & Behavioral Richness

Every design pattern below meets its `coding-ontology/v1` Pull Precondition; zero anemic `0`-method classes are introduced.

- **Pure Strategy / Wire Codec (`StudioRenderWireCodec` in `web/src/editor/adapters/byokStudioRenderAdapter.ts`):** Encapsulates provider-specific framing (`replicate`, `fal`, `custom`), `8 KiB` chunked base64 encoding, same-origin poll validation, secondary URL scheme enforcement, bounded base64 decoding, audio MIME/magic-byte verification, and secret-scrubbed error mapping in a pure, side-effect-free behavioral class.
- **Adapter (`ByokStudioRenderAdapter` in `web/src/editor/adapters/byokStudioRenderAdapter.ts`):** Adapts browser `fetch` and multi-step async polling/CDN downloads to Wave 1's single-method `StudioRenderPort` with strict `credentials: "omit"`, `referrerPolicy: "no-referrer"`, `AbortSignal`, `<= 12` poll cap, `<= 32 MiB` streaming cap, and zero idle network calls.
- **Encapsulated Local Repository / Vault (`StudioRenderVault` in `web/src/editor/adapters/studioRenderPanelView.ts`):** Enforces memory-default credential isolation (`jiwa.studioRender.config.v1`), atomic storage cleanup on mode transitions, and complete `Clear Key` erasure across memory, `sessionStorage`, and `localStorage`.
- **Immutable Value Object (`StudioRenderPanelViewModel` in `web/src/editor/adapters/studioRenderPanelView.ts`):** Projects `EditorSnapshot`, viewport width, and Wave 1 policy state into deterministic visibility (`>= 1024px` desktop Arrange only), score revision staleness fingerprints, control enablement, and safe download filenames without touching the DOM.
- **Stateful Audio Coordinator (`StudioRenderAuditionController` in `web/src/editor/adapters/studioRenderPanelView.ts`):** Owns the single active `ObjectURL`, raw audio bytes, and `<audio>` element lifecycle to guarantee bidirectional mutual exclusion against `PlaybackControlPort`, deterministic `URL.revokeObjectURL` hygiene, and leak-free disposal.
