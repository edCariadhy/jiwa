# BYOK Studio Audio-to-Audio Render Port, Adapter, and Lazy Arrange Panel

- **Goal:** `byok-studio-audio-render-and-desktop-sustainability` (`.bizwf/goals/byok-studio-audio-render-and-desktop-sustainability/charter.md`)
- **Rationale:** Implement the complete BYOK Studio Audio-to-Audio Render slice (narrow `StudioRenderPort` contract, pure domain validation and A/B audition policy, browser-local Replicate/Fal.ai/custom HTTP adapter with zero hardcoded keys, and lazy-loaded Arrange-only Studio Render UI wired to offline PCM16 `.wav` stem export) so `check:byok-audio-render-port-and-adapters` flips from FAIL to PASS (metric `33.33%` -> `50.0%`) while preserving the `15`-interface `ports.ts` ISP gate, `<= 500 LOC` domain purity ratchet, and zero initial-bundle bloat. Epic 2 will then add `.github/FUNDING.yml`, `README.md` support copy, the runtime-gated desktop-only Arrange sustainability rail, and the dual-viewport Playwright E2E spec to achieve `6/6` (`100%`).

## Target Paths

- `web/src/contracts/studioRender.ts`
- `web/src/contracts/index.ts`
- `web/src/editor/domain/ports.ts`
- `web/src/editor/domain/studioRenderPolicy.ts`
- `web/src/editor/domain/__tests__/studioRenderPolicy.test.ts`
- `web/src/editor/adapters/byokStudioRenderAdapter.ts`
- `web/src/editor/adapters/studioRenderPanelView.ts`
- `web/src/editor/adapters/arrangeRightInspectorView.ts`
- `web/src/editor/adapters/lazyStudioPanels.ts`
- `web/src/editor/adapters/editorShell.ts`
- `web/src/editor/adapters/__tests__/byokStudioRender.test.ts`
- `web/src/styles/editor.css`

## Verification Criteria

- `web/src/editor/domain/ports.ts` declares `StudioRenderPort` as an `export type` alias (preserving exactly `15` `export interface` blocks for the ISP invariant) and `web/src/contracts/studioRender.ts` exports typed `StudioRenderRequest`, `StudioRenderResult`, `StudioRenderConfig`, and `StudioRenderError` contracts re-exported from `web/src/contracts/index.ts`.
- `web/src/editor/domain/studioRenderPolicy.ts` stays zero-DOM and `<= 500 LOC` (passing `domainPurity.test.ts`), validating prompt, HTTPS/loopback endpoint URL, non-empty API key for remote endpoints, and WAV byte-size/duration bounds with fail-closed actionable error messages and secret scrubbing, plus pure A/B audition track state transitions.
- `web/src/editor/adapters/byokStudioRenderAdapter.ts` implements `StudioRenderPort` for Replicate, Fal.ai, and custom audio-conditioned endpoints using browser-local BYOK credentials (header-only auth, `credentials: "omit"`, `referrerPolicy: "no-referrer"`, `AbortSignal` support, zero hardcoded keys, and zero network calls at construction/idle).
- `web/src/editor/adapters/studioRenderPanelView.ts` is dynamically imported via `lazyStudioPanels.ts` inside the Arrange-only Right Inspector (never rendered in Rehearse or mobile), exposes `[data-testid="studio-render-prompt"]` and `[data-testid="studio-render-btn"]`, pipes `jiwa`'s offline PCM16 `.wav` stem export into `StudioRenderPort`, supports A/B audition switching between `Score Samples` and `Studio Render` plus audio download, and displays inline fail-closed error feedback without altering `.jiwa-header` height (`<= 40px`).
- `npm --prefix web run typecheck` and `npm --prefix web run test` pass with unit tests covering `studioRenderPolicy`, `byokStudioRenderAdapter`, and `studioRenderPanelView`, and `./scripts/goal-byok-studio-and-sustainability-oracle.sh` improves to `>= 50.0` (`3/6` checks passing: `go-core-zero-regression`, `byok-audio-render-port-and-adapters`, `web-typecheck-and-unit-tests`).

## Charter Path Guardrails (Hard Proof Gate)

- **Allowed Paths:** `web/src/**`, `web/e2e/**`, `.github/FUNDING.yml`, `README.md`, `docs/epics/**`
- **Forbidden Paths:** `scripts/goal-byok-studio-and-sustainability-oracle.sh`, `scripts/goal-verify.sh`, `testdata/corpus/**`, `docs/ontology.cue`, `pkg/core/**`
- **Protected Paths:** `.bizwf/goals/**`, `docs/ontology.cue`, `.github/workflows/**`, `Makefile`, `go.mod`, `go.sum`, `scripts/goal-byok-studio-and-sustainability-oracle.sh`, `scripts/goal-verify.sh`
- Any file outside Allowed Paths or matching Forbidden/Protected Paths fails post-epic proof verification.

---

# 01. Destination Document — `byok-studio-audio-render-port-and-ui`

> **Epic:** `byok-studio-audio-render-port-and-ui` (`jiwa` — Goal `byok-studio-audio-render-and-desktop-sustainability`, `.bizwf/goals/byok-studio-audio-render-and-desktop-sustainability/charter.md`, Vertical Epic 1 of 2)  
> **Workflow Track:** `--type swe` (multi-layer contract, pure domain validation/state policy, BYOK HTTP wire adapter, lazy Arrange inspector UI, WAV stem export bridge, and Vitest verification under `web/src/**`)  
> **Classification:** `dev_needed: true` | `fe_needed: true` | `state_diagram_needed: true`

## Essential Problem & Outcome

### The Problem
`jiwa` can already compile exact symbolic scores into timed playback plans and render offline PCM16 `.wav` stems (`StemExportPort` via `loadStemExporter`), and already supports BYOK LLM composition (`ByokComposeAdapter`). However, musicians and arrangers have no way to send their rendered score audio + a style prompt to their own audio-to-audio rendering endpoint (Replicate, Fal.ai, or a self-hosted/custom HTTP server) to audition a studio-rendered version alongside `jiwa`'s live `Score Samples`:

1. **No Typed Studio Render Contract or ISP-Safe Port (`web/src/contracts/`, `web/src/editor/domain/ports.ts`):** There is no notation-agnostic, provider-neutral `StudioRenderPort` contract (`wavBytes + stylePrompt + providerConfig -> renderedAudioBlob`) or typed error/result/config DTOs in `web/src/contracts/`.
2. **No Pure Validation, Bounds Enforcement, or A/B Audition State Machine (`web/src/editor/domain/studioRenderPolicy.ts`):** There is no zero-DOM domain policy enforcing prompt validity, HTTPS/loopback endpoint allowlists, remote API-key presence, WAV byte-size and duration ceilings (to fail closed on oversized scores before transmitting bytes), API-key secret scrubbing, or deterministic `Score Samples` vs. `Studio Render` A/B audition state transitions.
3. **No Browser-Local BYOK Audio-to-Audio Adapter (`web/src/editor/adapters/byokStudioRenderAdapter.ts`):** There is no opt-in HTTP adapter normalizing Replicate, Fal.ai, and custom audio-conditioned endpoints with header-only authentication, `credentials: "omit"`, `referrerPolicy: "no-referrer"`, `AbortSignal` cancellation, zero hardcoded keys, and zero idle/construction network activity.
4. **No Lazy Arrange-Only Studio Render Panel or ShareSheet-Independent Stem Bridge (`studioRenderPanelView.ts`, `arrangeRightInspectorView.ts`, `lazyStudioPanels.ts`, `editorShell.ts`):** `EditorShell.handleStemExport()` is currently coupled to `lazyPanels.createStemExportTarget()` (which requires `shareSheetSlot` to be loaded), and `ArrangeRightInspectorView` exposes only `Rules & Lint` and `Sound & Timbre` tabs. There is no lazy-loaded Arrange-only panel exposing `[data-testid="studio-render-prompt"]`, `[data-testid="studio-render-btn"]`, A/B audition toggle, rendered audio download, or inline fail-closed error feedback.

### Target Outcome & Measurable Exit Criteria
Ship the complete, lazy-loaded BYOK Studio Audio-to-Audio Render vertical slice across `web/src/contracts/`, `web/src/editor/domain/`, `web/src/editor/adapters/`, and `web/src/styles/editor.css` — advancing `./scripts/goal-byok-studio-and-sustainability-oracle.sh` from **`2/6` (`33.33%`)** to **`3/6` (`50.0%`)** (`check:go-core-zero-regression`, `check:byok-audio-render-port-and-adapters`, and `check:web-typecheck-and-unit-tests` all PASS), while setting up clean, testable hooks for Epic 2's `.github/FUNDING.yml`, desktop-only sustainability rail, and dual-viewport Playwright E2E spec.

- **Measurable Exit Criteria:**
  1. **Typed Contracts & ISP-Safe Port (`web/src/contracts/studioRender.ts`, `web/src/contracts/index.ts`, `web/src/editor/domain/ports.ts`):**
     - `web/src/contracts/studioRender.ts` (zero imports outside `web_contracts`) exports `StudioRenderProvider`, `StudioRenderStorageMode`, `StudioRenderConfig`, `StudioRenderRequest`, `StudioRenderResult`, `StudioRenderError`, `StudioRenderErrorStage`, `StudioRenderAuditionTrack`, and bounded constants (`STUDIO_RENDER_MAX_WAV_BYTES`, `STUDIO_RENDER_MAX_DURATION_SEC`, `STUDIO_RENDER_MAX_PROMPT_CHARS`), all re-exported from `web/src/contracts/index.ts`.
     - `web/src/editor/domain/ports.ts` declares `StudioRenderPort` as `export type StudioRenderPort = { ... };` (`<= 4` methods), preserving **exact `15` `export interface` blocks** and zero hardcoded secret prefixes or cloud URLs (`agentContracts.test.ts`, `soundbankManifest.test.ts`, `valueObjects.test.ts`).
  2. **Pure Domain Policy & `<= 500 LOC` Ratchet (`web/src/editor/domain/studioRenderPolicy.ts`, `studioRenderPolicy.test.ts`):**
     - Zero DOM/browser/WASM/Verovio/`../adapters/` references and strictly `<= 500 LOC` (passing `domainPurity.test.ts`).
     - Validates style prompt (non-empty, length cap), endpoint URL (`https:` anywhere or `http:` strictly on `localhost` / `127.0.0.1` / `[::1]`), non-empty API key for non-loopback endpoints, and WAV byte-size & duration ceilings with fail-closed actionable error messages.
     - Scrubs API key substrings from all error strings (`scrubStudioRenderSecret`).
     - Provides pure A/B audition state transitions (`idle` -> `exporting-wav` -> `rendering` -> `ready` [`score-samples` | `studio-render`] | `error` | `cancelled`).
  3. **Browser-Local BYOK HTTP Adapter (`web/src/editor/adapters/byokStudioRenderAdapter.ts`):**
     - Implements `StudioRenderPort` for `replicate`, `fal`, and `custom` endpoints using injected/browser `fetch`.
     - Enforces header-only auth (never query params), `credentials: "omit"`, `referrerPolicy: "no-referrer"`, `AbortSignal` support, zero hardcoded keys, zero network calls on construction/idle, and secret scrubbing across network/CORS/HTTP/parse errors.
     - Handles both direct binary audio responses (`audio/*` / `application/octet-stream`) and JSON audio-URL / base64-data-URI payloads cleanly with scheme validation and byte-size bounds.
  4. **Lazy Arrange-Only Studio Render Panel & ShareSheet-Independent Stem Export (`studioRenderPanelView.ts`, `arrangeRightInspectorView.ts`, `lazyStudioPanels.ts`, `editorShell.ts`, `editor.css`):**
     - Dynamically imported inside `lazyStudioPanels.ts` (never loaded on default Studio Home / Rehearse boot, never rendered in Rehearse posture or mobile viewports, zero changes to `web/vite.config.ts`).
     - Mounted inside `ArrangeRightInspectorView` as an Arrange-only `Studio Render` tab without breaking existing `Rules & Lint` / `Sound & Timbre` tab behavior or touching `editorSession.ts` (currently `493/500 LOC`).
     - Exposes `[data-testid="studio-render-prompt"]`, `[data-testid="studio-render-btn"]`, provider/endpoint/API-key inputs (browser-local opt-in storage with clear-key control), A/B audition toggle (`Score Samples` vs. `Studio Render` with mutually exclusive playback and `URL.revokeObjectURL` cleanup), rendered audio download, and inline fail-closed error feedback.
     - Pipes `jiwa`'s offline PCM16 `.wav` stem export directly via a ShareSheet-independent `EditorShell` callback (`loadStemExporter` -> `renderStem`) without altering `.jiwa-header` height (`<= 40px`).
  5. **Unit Tests & Oracle Advancement (`>= 50.0%`):**
     - `web/src/editor/domain/__tests__/studioRenderPolicy.test.ts` and `web/src/editor/adapters/__tests__/byokStudioRender.test.ts` pass via `npm --prefix web run test`.
     - `npm --prefix web run typecheck`, `npm --prefix web run test`, `npm --prefix web run build` (within initial entry JS budget), `bizwf ontology check`, and `./scripts/goal-byok-studio-and-sustainability-oracle.sh` (`>= 50.0`, `3/6` checks passing) all succeed with zero edits to forbidden/protected paths.

### Core Architectural Invariants (Non-Negotiable)
1. **Strict `ports.ts` ISP Gate (`15` `export interface` Blocks):** `StudioRenderPort` MUST be an `export type` alias with `<= 4` methods; `ports.ts` MUST contain zero secret prefixes (`sk-proj-`, `AIzaSy`, `AKIA`) and zero hardcoded cloud URLs (`https://api.`, `https://generativelanguage.`).
2. **Ontology Import Boundaries (`docs/ontology.cue`):** `web_contracts` (`web/src/contracts/**`) has `allowed_imports: []`; `web_editor` (`web/src/editor/**`) has `allowed_imports: ["web_contracts"]` — never import `web/src/playback/**` or `web/src/engraver/**` from `web/src/editor/**`.
3. **Domain Purity & `<= 500 LOC` Ceiling (`domainPurity.test.ts`):** Every `web/src/editor/domain/*.ts` file stays `<= 500 LOC` with zero DOM/browser/WASM/Verovio/`../adapters/` references; avoid growing `editorSession.ts` (`493/500 LOC`).
4. **Zero Hardcoded Keys & Zero Idle Network I/O:** Credentials live strictly browser-local (memory/session by default, optional opt-in `localStorage`), sent exclusively in request headers with `credentials: "omit"` and `referrerPolicy: "no-referrer"`; zero network requests at boot, construction, or idle.
5. **Arrange-Only & Lazy-Loaded Sanctuary:** `studioRenderPanelView.ts` and `byokStudioRenderAdapter.ts` are dynamically imported only when Arrange loads; **0** Studio Render DOM nodes appear in Rehearse posture or mobile viewports, and `.jiwa-header` height remains `<= 40px`.
6. **Hard Charter Path Guardrails:** Zero edits to `pkg/core/**`, `web/vite.config.ts`, `docs/ontology.cue`, `scripts/goal-byok-studio-and-sustainability-oracle.sh`, `scripts/goal-verify.sh`, `testdata/corpus/**`, or `.bizwf/goals/**`.

---

## Falsification & Scope (`dev_needed`)

### Classification Rationale
- **`dev_needed: true`**: Requires new contracts, pure domain validation/A-B state policy, browser-local BYOK HTTP adapter, ShareSheet-independent WAV stem export wiring, lazy Arrange inspector UI, CSS, and comprehensive Vitest unit tests.
- **`fe_needed: true`**: Delivers a user-facing `StudioRenderPanelView` inside `ArrangeRightInspectorView` with prompt/provider/key controls, A/B audition switcher, inline error feedback, and responsive styling in `web/src/styles/editor.css`.
- **`state_diagram_needed: true`**: Justified by a genuine multi-stage async lifecycle & mutual-exclusion A/B playback machine (`Idle -> ExportingWav -> RenderingRemote -> Ready(AuditionTrack: score-samples | studio-render) | Failed | Cancelled`, plus `Disposed` abort + Object URL revocation). A Stage 4 state diagram prevents concurrent-render races, overlapping audio playback, and Blob URL leaks.

### Anti-Agreement Challenges & Empirical Falsification Findings (For Stage 2 Research Council)

A zero-code audit of `.bizwf/goals/byok-studio-audio-render-and-desktop-sustainability/charter.md`, `scripts/goal-byok-studio-and-sustainability-oracle.sh`, `docs/ontology.cue`, `web/src/contracts/index.ts`, `web/src/contracts/playback.ts`, `web/src/contracts/__tests__/agentContracts.test.ts`, `web/src/editor/domain/ports.ts`, `web/src/editor/domain/__tests__/domainPurity.test.ts`, `web/src/editor/adapters/{byokComposeAdapter.ts,arrangeRightInspectorView.ts,lazyStudioPanels.ts,editorShell.ts}`, `web/src/editor/adapters/__tests__/arrangeErgonomicsViews.test.ts`, and `web/vite.config.ts` surfaced **seven concrete technical traps** for Stage 2 to resolve before coding:

1. **`web/vite.config.ts` Is Outside Charter Allowed Paths (`web/src/**`, `web/e2e/**`, `.github/FUNDING.yml`, `README.md`, `docs/epics/**`):**
   - *Empirical finding:* `web/vite.config.ts` classifies manual chunks via regexes (`ARRANGE_RE`, `AGENT_RE`, etc.), but `vite.config.ts` is NOT in Allowed Paths — modifying it fails the post-epic path proof gate!
   - *Challenge:* Static imports of `studioRenderPanelView.ts` or `byokStudioRenderAdapter.ts` from `editorShell.ts` or `lazyStudioPanels.ts` would pull them into the initial entry bundle (`index-*.js`).
   - *Required Stage 2 Decision:* Load `studioRenderPanelView.ts` and `byokStudioRenderAdapter.ts` strictly via dynamic `import()` inside `lazyStudioPanels.ts` (either inside `loadArrangeBundle()` or a dedicated lazy `studioRender` import triggered when Arrange / Studio Render tab activates), letting Rollup code-split them automatically with zero edits to `vite.config.ts` and zero initial-bundle bloat.

2. **`EditorShell.handleStemExport()` Depends on `shareSheetSlot` Being Loaded (`editorShell.ts:1259`):**
   - *Empirical finding:* `editorShell.ts:1259` constructs `StemExportRequest` via `this.lazyPanels.createStemExportTarget(...)`, which returns `null` unless the user has already opened the Share Sheet (`shareSheetSlot.get() !== null`).
   - *Challenge:* An arranger clicking `[data-testid="studio-render-btn"]` inside the Arrange Right Inspector will almost never have opened the Share Sheet first; reusing `handleStemExport` as-is would silently no-op!
   - *Required Stage 2 Decision:* Add a ShareSheet-independent async helper in `EditorShell` (e.g., `exportFullScoreWavForStudioRender(): Promise<StemExportResult>`) that lazily resolves `this.resolvedStemExporter ?? await this.deps.loadStemExporter()`, calls `this.ensureCachedPlan()`, constructs a full-mix `StemExportRequest` from `snap.rehearsal`, runs `exporter.renderStem(req)`, and returns the `StemExportResult` (`wavBytes`, `durationSec`, `sampleRate`) directly to `StudioRenderPanelView`.

3. **`web/src/editor/domain/editorSession.ts` Is at `493 / 500` LOC (`domainPurity.test.ts` Hard Ratchet):**
   - *Empirical finding:* `wc -l web/src/editor/domain/editorSession.ts` is `493` lines, and `domainPurity.test.ts:28` fails the build if any `web/src/editor/domain/*.ts` file exceeds `500` lines.
   - *Challenge:* Adding Studio Render tab state, render status, or A/B audition actions into `editorSession.ts` will immediately breach the 500 LOC ceiling and needlessly couple global score-editing state to an Arrange-only inspector panel.
   - *Required Stage 2 Decision:* Keep `editorSession.ts` completely untouched (`0` LOC delta). House all pure Studio Render validation, bounds checking, secret scrubbing, and A/B audition state transitions inside `web/src/editor/domain/studioRenderPolicy.ts` (`<= 500 LOC`, zero DOM), and keep the `Studio Render` inspector tab selection local to `ArrangeRightInspectorView` + `StudioRenderPanelView`.

4. **Existing `ArrangeRightInspectorView` Unit Tests Assert 2-Tab `timbrePanelOpen` Semantics (`arrangeErgonomicsViews.test.ts:362-455`):**
   - *Empirical finding:* `arrangeErgonomicsViews.test.ts` tests `ArrangeRightInspectorViewModel.fromSnapshot(snap).activeTab` (`"rules" | "sound"`), verifies `inspector-tab-rules` defaults to `aria-selected="true"`, clicking `inspector-tab-sound` dispatches `ToggleTimbrePanel` and selects `sound`, and leaving Arrange reparents `TimbrePanelView` back to `floatingHost`.
   - *Challenge:* Changing `ArrangeRightInspectorViewModel.activeTab` or breaking `timbrePanelOpen` sync will regress `arrangeErgonomicsViews.test.ts`, and rendering `StudioRenderPanelView` unconditionally would leak it into Rehearse/mobile.
   - *Required Stage 2 Decision:* Keep `ArrangeRightInspectorViewModel` backward-compatible (`activeTab: "rules" | "sound"` driven by `snap.timbrePanelOpen`), add an optional `studioRenderPanel` slot and 3rd tab (`Studio Render`, `data-testid="inspector-tab-studio-render"`) controlled by local inspector state (`studioTabActive: boolean`) that automatically resets to `false` whenever `snap.posture !== "arrange"`, `snap.score === null`, or the user clicks `Rules & Lint` / `Sound & Timbre` (or `timbrePanelOpen` toggles externally). Ensure `StudioRenderPanelView` is never reparented to `floatingHost` — it stays strictly inside `.jiwa-right-inspector` (which is hidden in Rehearse and on mobile viewports).

5. **`agentContracts.test.ts` Static Secret & Hardcoded-URL Audit on `ports.ts` (`agentContracts.test.ts:347-380`):**
   - *Empirical finding:* `agentContracts.test.ts` runs regexes asserting `web/src/editor/domain/ports.ts` has exactly `15` `export interface` blocks AND zero occurrences of `sk-proj-`, `AIzaSy`, `AKIA`, `https://api.`, or `https://generativelanguage.`.
   - *Challenge:* Adding `export interface StudioRenderPort` or placing example provider URLs like `https://api.replicate.com/...` in `ports.ts` (even in JSDoc comments!) will immediately fail `agentContracts.test.ts`!
   - *Required Stage 2 Decision:* Declare `export type StudioRenderPort = { renderAudio(req: StudioRenderRequest): Promise<StudioRenderResult>; };` in `web/src/editor/domain/ports.ts` with zero URL strings in JSDoc or code; keep any provider endpoint hints strictly inside `byokStudioRenderAdapter.ts` / `studioRenderPanelView.ts` (and user-overridable via input).

6. **BYOK Audio-to-Audio Wire Protocol Diversity & Binary/JSON Response Safety (`byokStudioRenderAdapter.ts`):**
   - *Empirical finding:* Audio-conditioned providers differ in auth headers and response formats: Replicate uses `Authorization: Token <key>` and returns JSON (`output` URL string/array or `urls.get` / `audio_base64`), Fal.ai uses `Authorization: Key <key>` and returns JSON (`audio.url` / `audio_file.url` / `output`), while custom/self-hosted endpoints use `Authorization: Bearer <key>` and may return either raw `audio/wav`/`audio/mpeg` bytes directly or JSON.
   - *Challenge:* Naive `response.json()` fails on binary `audio/wav` responses; naive URL follow without scheme/size checks opens SSRF-like `javascript:`/`file:` or unbounded-memory bugs; raw HTTP error bodies may echo the user's API key.
   - *Required Stage 2 Decision:* Freeze `StudioRenderWireCodec` in `byokStudioRenderAdapter.ts` (mirroring `ByokWireCodec` in `byokComposeAdapter.ts`):
     - Validate request via `StudioRenderPolicy.validateRequest(req)` before touching `fetch` (fail closed on empty prompt, invalid URL, missing remote key, empty WAV, or WAV exceeding `STUDIO_RENDER_MAX_WAV_BYTES` / `STUDIO_RENDER_MAX_DURATION_SEC`).
     - Send WAV + prompt + optional parameters cleanly (JSON with base64 WAV data URI for Replicate/Fal.ai/custom JSON, or configurable multipart/JSON), strictly with header-only auth, `credentials: "omit"`, `referrerPolicy: "no-referrer"`, and `AbortSignal`.
     - Parse direct `audio/*` / `application/octet-stream` responses into `Blob`, OR extract audio from JSON (`audioBase64` / `data:audio/...` / validated `https:` or loopback `http:` audio URL fetched with `credentials: "omit"`, `referrerPolicy: "no-referrer"`, and `AbortSignal`).
     - Scrub `config.apiKey` from every error message before returning `{ ok: false, error }`.

7. **A/B Audition Audio Mutual Exclusion, Object URL Cleanup & Score-Edit Staleness (`studioRenderPanelView.ts` + `studioRenderPolicy.ts`):**
   - *Empirical finding:* `jiwa` plays `Score Samples` via `PlaybackControlPort` (`pbCtrl.play()` / `pbCtrl.stop()`), while `Studio Render` produces an opaque `Blob` (`audio/wav`, `audio/mpeg`, etc.) played via browser `HTMLAudioElement` (`URL.createObjectURL(blob)`).
   - *Challenge:* Clicking `Play` on `Studio Render` while `Score Samples` is playing produces cacophonous double audio; re-rendering or disposing without `URL.revokeObjectURL` leaks memory; editing the score after rendering makes the rendered audio stale relative to the current score.
   - *Required Stage 2 Decision:* Freeze pure A/B audition state transitions in `studioRenderPolicy.ts` (`score-samples` vs. `studio-render`, plus `renderedScoreRevision` staleness badge when `snap.score.revision` advances), stop `pbCtrl` before playing the `Studio Render` `<audio>` element (and pause `<audio>` before playing `Score Samples`), abort any in-flight `AbortController` on cancel/re-render/dispose, and revoke previous `ObjectURL`s deterministically on replacement or `dispose()`.

### Cheapest Pre-Implementation Falsification Gates
1. **Gate 1 — Contracts, ISP & Domain Purity Audit:** `npx --prefix web vitest run src/contracts/__tests__/agentContracts.test.ts src/editor/domain/__tests__/domainPurity.test.ts src/editor/domain/__tests__/valueObjects.test.ts src/editor/domain/__tests__/studioRenderPolicy.test.ts` confirms `15` `export interface` blocks in `ports.ts`, zero secret/cloud-URL leaks, `<= 500 LOC` domain purity, and full `studioRenderPolicy` validation + A/B state coverage.
2. **Gate 2 — Adapter, Inspector & Lazy Panel Unit Tests:** `npx --prefix web vitest run src/editor/adapters/__tests__/byokStudioRender.test.ts src/editor/adapters/__tests__/arrangeErgonomicsViews.test.ts src/editor/adapters/__tests__/lazyStudioPanels.test.ts` confirms Replicate/Fal/custom wire framing, secret scrubbing, zero idle network calls, Arrange-only lazy loading, ShareSheet-independent stem export piping, A/B audition switching, and zero regressions on existing inspector/lazy-panel tests.
3. **Gate 3 — Full Typecheck, Unit Suite, Build, Ontology & Oracle (`>= 50.0%`):** `npm --prefix web run typecheck && npm --prefix web run test && npm --prefix web run build && bizwf ontology check && ./scripts/goal-byok-studio-and-sustainability-oracle.sh` confirm `3/6` (`50.0%`) checks passing (`go-core-zero-regression`, `byok-audio-render-port-and-adapters`, `web-typecheck-and-unit-tests`) with zero initial-bundle regression and zero edits to forbidden/protected paths.

### Explicit In-Scope vs. Out-of-Scope Boundaries

**In Scope (`byok-studio-audio-render-port-and-ui` — Vertical Epic 1):**
- `web/src/contracts/studioRender.ts` & `web/src/contracts/index.ts`: Narrow, provider-agnostic Studio Render DTOs, error types, and bounds constants.
- `web/src/editor/domain/ports.ts`: `export type StudioRenderPort` alias (`<= 4` methods, preserving `15` `export interface` blocks).
- `web/src/editor/domain/studioRenderPolicy.ts` & `web/src/editor/domain/__tests__/studioRenderPolicy.test.ts`: Pure zero-DOM validation (prompt, HTTPS/loopback URL, remote API key, WAV byte/duration bounds), secret scrubbing, and A/B audition state machine.
- `web/src/editor/adapters/byokStudioRenderAdapter.ts`: Browser-local BYOK HTTP adapter for Replicate, Fal.ai, and custom audio-conditioned endpoints (`credentials: "omit"`, `referrerPolicy: "no-referrer"`, header-only auth, `AbortSignal`, zero hardcoded keys, zero idle fetches).
- `web/src/editor/adapters/studioRenderPanelView.ts`, `arrangeRightInspectorView.ts`, `lazyStudioPanels.ts`, `editorShell.ts`, `web/src/styles/editor.css`: Lazy-loaded Arrange-only Studio Render tab & panel exposing `[data-testid="studio-render-prompt"]`, `[data-testid="studio-render-btn"]`, browser-local BYOK config, ShareSheet-independent offline PCM16 `.wav` stem piping, A/B audition switcher (`Score Samples` vs. `Studio Render`), rendered audio download, and inline fail-closed error feedback with `.jiwa-header` untouched (`<= 40px`).
- `web/src/editor/adapters/__tests__/byokStudioRender.test.ts`: Deterministic unit tests covering `byokStudioRenderAdapter` and `studioRenderPanelView` (plus `ArrangeRightInspectorView` / `LazyStudioPanels` integration).

**Explicitly Out of Scope (Deferred to Epic 2 or Forbidden):**
- `.github/FUNDING.yml` and `README.md` "Support jiwa" section (Epic 2 — `check:funding-and-oss-airgap`).
- Runtime-gated desktop-only (`>= 1280px`) Arrange sustainability rail (Epic 2 — `check:e2e-desktop-only-rail-and-mobile-rehearse-airgap`).
- Dual-viewport Playwright E2E spec `web/e2e/byok-studio-render-and-desktop-rail.spec.ts` (Epic 2 — `check:e2e-byok-studio-render-ab-audition` and `check:e2e-desktop-only-rail-and-mobile-rehearse-airgap`).
- Any edits to `web/vite.config.ts`, `web/index.html`, `pkg/core/**`, `docs/ontology.cue`, `scripts/goal-byok-studio-and-sustainability-oracle.sh`, `scripts/goal-verify.sh`, `testdata/corpus/**`, or `.bizwf/goals/**`.
- Server-side proxies, hardcoded API keys, or third-party tracking/ad scripts.

### Planned Domain Fan-Out (Post-Design)
1. `studio-render-contracts-and-policy` (`web/src/contracts/studioRender.ts`, `web/src/contracts/index.ts`, `web/src/editor/domain/ports.ts`, `web/src/editor/domain/studioRenderPolicy.ts`, `web/src/editor/domain/__tests__/studioRenderPolicy.test.ts`): Typed Studio Render contracts, `export type StudioRenderPort` (preserving `15` interfaces in `ports.ts`), zero-DOM `<= 500 LOC` validation/secret-scrubbing/A-B audition policy, and policy unit tests.
2. `studio-render-adapter-and-lazy-ui` (`web/src/editor/adapters/byokStudioRenderAdapter.ts`, `web/src/editor/adapters/studioRenderPanelView.ts`, `web/src/editor/adapters/arrangeRightInspectorView.ts`, `web/src/editor/adapters/lazyStudioPanels.ts`, `web/src/editor/adapters/editorShell.ts`, `web/src/styles/editor.css`, `web/src/editor/adapters/__tests__/byokStudioRender.test.ts`): Browser-local Replicate/Fal.ai/custom BYOK adapter, ShareSheet-independent WAV stem export bridge in `EditorShell`, lazy-loaded Arrange-only Studio Render panel & inspector tab, responsive styles, and adapter/UI unit tests.

---

## Nominated Research Council Experts

`nominated_personas: [byok-security-and-protocol-architect, editor-domain-and-isp-boundary-auditor, audio-audition-and-lazy-ui-architect]`

1. **`byok-security-and-protocol-architect`**: Audits `web/src/contracts/studioRender.ts`, `studioRenderPolicy.ts`, and `byokStudioRenderAdapter.ts` for zero hardcoded keys, HTTPS/loopback-only URL enforcement, header-only auth for Replicate/Fal.ai/custom endpoints, `credentials: "omit"`, `referrerPolicy: "no-referrer"`, `AbortSignal` cancellation, binary vs. JSON/URL response safety, WAV size/duration ceilings, browser-local opt-in credential storage, and airtight secret scrubbing on every error path.
2. **`editor-domain-and-isp-boundary-auditor`**: Audits `web/src/editor/domain/ports.ts` (strict `15` `export interface` blocks, `export type StudioRenderPort` `<= 4` methods, zero cloud URLs/secret prefixes), `docs/ontology.cue` import boundaries (`web_contracts` `[]`, `web_editor` `["web_contracts"]`), `domainPurity.test.ts` (`studioRenderPolicy.ts <= 500 LOC`, zero DOM, `editorSession.ts` untouched at `493 LOC`), and ShareSheet-independent `StemExportPort` wiring in `EditorShell`.
3. **`audio-audition-and-lazy-ui-architect`**: Freezes the `StudioRenderPanelView` async pipeline & A/B audition state machine (`Idle -> ExportingWav -> RenderingRemote -> Ready(score-samples | studio-render) | Failed | Cancelled | Disposed`), mutual-exclusion playback between `PlaybackControlPort` and rendered audio `Blob` (`URL.revokeObjectURL` hygiene), dynamic-`import()` lazy chunking in `lazyStudioPanels.ts` without touching `web/vite.config.ts`, backward-compatible `ArrangeRightInspectorView` 3rd tab (strictly Arrange-only, zero Rehearse/mobile nodes, `.jiwa-header <= 40px`), and `[data-testid="studio-render-prompt"]` / `[data-testid="studio-render-btn"]` testability for Epic 2 E2E.
