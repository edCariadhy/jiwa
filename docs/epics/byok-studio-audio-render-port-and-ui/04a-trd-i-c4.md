# 04a. TRD I — C4 System Architecture & Cross-Domain Contracts (`byok-studio-audio-render-port-and-ui`)

> **Epic:** `byok-studio-audio-render-port-and-ui` (`jiwa` — Goal `byok-studio-audio-render-and-desktop-sustainability`, Vertical Epic 1 of 2)  
> **Upstream Gates:** `01-destination-document.md` (`approved_by: human`), `02b-epic-prd.md` (`approved_by: human`), `docs/ontology.cue`, `AGENTS.md`  
> **Owner:** `software-principal` | **Classification:** `dev_needed: true`, `fe_needed: true`, `state_diagram_needed: true`  
> **Bounded Domains:** `domains: [studio-render-contracts-and-policy, studio-render-adapter-and-lazy-ui]`  
> **Execution Waves:** `domain_waves: [studio-render-contracts-and-policy:1, studio-render-adapter-and-lazy-ui:2]`  
> **Architecture Standard Amendment (`04b`):** **Not required** — 100% compliant with `AGENTS.md`, `docs/ontology.cue`, and Charter Path Guardrails (see Section 9).

---

## In Three Sentences

Arrangers can already export offline audio from their scores in the browser, yet they cannot turn that performance into a studio render using their own audio model. This architecture splits delivery into two ordered web domains: typed contracts and pure validation merge first, followed by a browser-local audio adapter, a direct stem bridge, and a lazy desktop inspector tab. Musicians gain mutually exclusive A/B auditioning and local downloads with zero server costs, zero hardcoded keys, and zero clutter for rehearsal or mobile singers.

## At-a-Glance Snapshot

| Dimension | Architectural Decision |
| :--- | :--- |
| **Bounded Domains** | Two ordered waves: contracts/policy (Wave 1), adapter/lazy UI (Wave 2) |
| **Ontology Delta** | Zero edits to `docs/ontology.cue` (`246` checked files, `0` diagnostics) |
| **Port & Purity Locks** | `ports.ts` locked at `15` interfaces; `editorSession.ts` untouched (`493` LOC) |
| **Lazy Chunking** | Dynamic `import()` inside `loadArrangeBundle()`; zero `vite.config.ts` edits |
| **Security Posture** | Memory-default vault, header-only auth, `32 MiB` cap, scrubbed errors |
| **Goal Oracle Exit** | Lift `goal-byok-studio-and-sustainability-oracle.sh` from `2/6` to `3/6` (`50.0%`) |

---

## 1. Worked End-to-End Flow & Architectural Goals

Follow choir arranger Maya as she renders *Ode to Joy* on a `1440x900` desktop workspace without exposing keys or disturbing singers on mobile:

1. **Lazy panel activation in Arrange:** Maya opens *Ode to Joy* in desktop Arrange and clicks the `Studio Render` tab inside the `276px` right inspector. Dynamic imports inside `loadArrangeBundle()` load the panel and adapter without touching the cold-boot entry chunk or adding nodes in Rehearse or mobile.
2. **Pre-flight validation before any I/O:** Maya chooses `Replicate`, enters her HTTPS endpoint, types her API key into the memory-default vault, and writes a style prompt. Clicking `Render Studio Audio` runs pure policy checks first so invalid URLs, empty prompts, or missing remote keys fail closed with `0` network calls.
3. **ShareSheet-free offline WAV export:** `EditorShell` acquires `stemBusyTarget = "studio-render"` locally, resolves the offline stem exporter, renders the `22.05 kHz` full-mix WAV, and releases the lock before any remote HTTP request starts. Pure bounds validation rejects inputs under `44 B`, above `16 MiB`, or over `180` seconds.
4. **Hardened BYOK wire request and response checks:** `ByokStudioRenderAdapter` encodes WAV bytes in `8 KiB` chunks and sends header-only auth with `credentials: "omit"`, `referrerPolicy: "no-referrer"`, and `AbortSignal`. It bounds same-origin polling to `12` retries, strips `Authorization` on secondary asset downloads, enforces a `32 MiB` output cap, verifies audio MIME and magic bytes, and scrubs keys from every error.
5. **Mutually exclusive A/B audition and teardown:** Maya plays `Studio Render`, which stops `Score Samples` first, then switches back to `Score Samples`, pausing studio audio immediately. She downloads the file through `BrowserFilePort`; editing bar 4 raises a non-blocking `Score changed` badge, and leaving Arrange or disposing aborts active work and revokes the Blob URL.

### Non-Negotiable Architectural Invariants

- **Strict ontology import boundaries:** Keep `web/src/contracts/**` at zero external imports and `web/src/editor/**` importing strictly from `web/src/contracts`. Never import `web/src/playback/**` or `web/src/engraver/**` inside `web/src/editor/**`.
- **Locked `ports.ts` ISP gate and zero secret tokens:** Declare `StudioRenderPort` as a single-method `export type` alias so `ports.ts` stays at exact `15` exported interfaces. Keep `web/src/contracts/studioRender.ts` and `ports.ts` completely free of secret prefixes and hardcoded cloud URLs, including inside JSDoc comments.
- **Domain purity and `500`-line ratchet:** Keep `editorSession.ts` completely untouched (`493/500` LOC) and keep `studioRenderPolicy.ts` zero-DOM at `<= 500` lines. Keep `lazyStudioPanels.ts` (currently `497/500` LOC) compact and preserve its exact `7` loader slots.
- **Zero idle network and strict Arrange airgap:** Construct `ByokStudioRenderAdapter` with `0` network fetches. Render `0` Studio Render DOM nodes in Rehearse posture or viewports `< 1024px`, and keep `.jiwa-header` height `<= 40px`.
- **Charter path guardrails:** Keep every code change inside `web/src/**` and specs under `docs/epics/**`. Never modify `pkg/core/**`, `web/vite.config.ts`, `web/index.html`, `docs/ontology.cue`, `.github/FUNDING.yml`, `README.md`, or frozen oracle scripts.

---

## 2. C4 Level 1 — System Context

In Vertical Epic 1, `jiwa` adds a client-side studio render pipeline that pipes locally synthesized score WAV audio to a user-chosen audio-to-audio endpoint while leaving Go core, engraving, and playback engines untouched.

![C4 Level 1: System Context](./diagrams/04a-c4-context.excalidraw.svg)

*Canonical editable Excalidraw source: [04a-c4-context.excalidraw](./diagrams/04a-c4-context.excalidraw)*

### Context Actors & External Boundaries

| Actor or System | Role | Interaction Boundary |
| :--- | :--- | :--- |
| **Maya (Choir Arranger)** | Desktop User | Configures prompt and provider, triggers render, auditions A/B in Arrange |
| **Budi (Privacy Musician)** | Security User | Uses memory-default vault, Clear Key hygiene, and local audio download |
| **Tika (Choir Singer)** | Rehearsal User | Uses Rehearse and `390x844` mobile with `0` studio nodes and `0` boot I/O |
| **jiwa Web Studio** | Owned System | Hosts Wave 1 contracts/policy and Wave 2 BYOK adapter/lazy Arrange UI |
| **Audio Endpoints** | External BYOK | Replicate, Fal.ai, or custom HTTPS/loopback server; opt-in header auth only |
| **Browser Platform** | Web Runtime | Provides `fetch`, `AbortSignal`, `Blob`, `HTMLAudioElement`, opt-in storage |
| **Frozen Foundations** | Upstream Runtime | Pure Go WASM core, Verovio, `StemExportPort`, `PlaybackControlPort` |
| **Vitest & Goal Oracle** | Verification | Proves purity, ISP locks, wire security, lazy airgap, and `3/6` oracle |

---

## 3. C4 Level 2 — Containers, Bounded Domains & Execution Waves

This epic executes across **two strictly disjoint bounded domains in two ordered waves** (`domains: [studio-render-contracts-and-policy, studio-render-adapter-and-lazy-ui]`, `domain_waves: [studio-render-contracts-and-policy:1, studio-render-adapter-and-lazy-ui:2]`). Wave 1 merges contracts, the segregated port alias, and the pure domain policy onto `main` before Wave 2 dispatches the wire adapter, ShareSheet-free stem bridge, and lazy Arrange UI.

![C4 Level 2: Container Architecture](./diagrams/04a-c4-containers.excalidraw.svg)

*Canonical editable Excalidraw source: [04a-c4-containers.excalidraw](./diagrams/04a-c4-containers.excalidraw)*

### Why Two Ordered Waves

- **Strict compile-time dependency:** Wave 2's adapter, inspector, and tests import `StudioRender*` DTOs, `StudioRenderPort`, and `StudioRenderPolicy` directly from Wave 1. Merging Wave 1 first eliminates duplicate stubs and branch conflicts.
- **Zero overlapping write paths:** Every file in Wave 1 lives under `web/src/contracts/` or `web/src/editor/domain/`, while every file in Wave 2 lives under `web/src/editor/adapters/` or `web/src/styles/editor.css`.
- **Clean verification gates:** Wave 1 locks down the `15`-interface `ports.ts` invariant, zero-secret static audit, and `domainPurity.test.ts` before any DOM or `fetch` adapter code is written.

### Bounded Domain Ownership Matrix

| Wave | Bounded Domain | Exclusive Write Paths | Core Deliverable |
| :---: | :--- | :--- | :--- |
| **Wave 1** | `studio-render-contracts-and-policy` | `web/src/contracts/studioRender.ts`, `contracts/index.ts`, `editor/domain/ports.ts`, `studioRenderPolicy.ts`, `studioRenderPolicy.test.ts` | Typed DTOs, bounds constants, `StudioRenderPort` alias, pure validation, scrubbing, A/B state |
| **Wave 2** | `studio-render-adapter-and-lazy-ui` | `editor/adapters/byokStudioRenderAdapter.ts`, `studioRenderPanelView.ts`, `arrangeRightInspectorView.ts`, `lazyStudioPanels.ts`, `editorShell.ts`, `styles/editor.css`, `byokStudioRender.test.ts` | BYOK wire adapter, ShareSheet-free stem bridge, lazy Arrange 3rd tab, A/B playback, Vitest suite |

**Read-Only References:** `web/src/contracts/playback.ts`, `web/src/editor/domain/agentBridgePolicy.ts`, `web/src/editor/domain/editorSession.ts`, `web/src/editor/adapters/byokComposeAdapter.ts`, `web/src/editor/adapters/domFocusAdapter.ts`, `web/src/editor/adapters/shareSheetView.ts`, `web/src/contracts/__tests__/agentContracts.test.ts`, `web/src/editor/domain/__tests__/domainPurity.test.ts`.

**Must Never Touch:** `pkg/core/**`, `web/src/playback/**`, `web/src/engraver/**`, `web/src/editor/domain/editorSession.ts`, `web/vite.config.ts`, `web/index.html`, `docs/ontology.cue`, `.github/FUNDING.yml`, `README.md`, `web/e2e/**`, `scripts/goal-byok-studio-and-sustainability-oracle.sh`, `scripts/goal-verify.sh`, `testdata/corpus/**`, `.bizwf/goals/**`, `.github/workflows/**`.

---

## 4. Layer-2 Cross-Domain State Handoff

Because `state_diagram_needed: true` and two bounded domains share one asynchronous render and A/B audition lifecycle, the diagram below freezes exact domain ownership and cross-boundary handoffs without duplicating `02b` business prose or `05a` per-domain reducer internals.

![Layer-2 Cross-Domain State Handoff](./diagrams/04a-state-handoff.excalidraw.svg)

*Canonical editable Excalidraw source: [04a-state-handoff.excalidraw](./diagrams/04a-state-handoff.excalidraw)*

### Cross-Domain Handoff Contract Matrix

| Step | Producing Boundary | Consuming Boundary | Invariant Enforced at Handoff |
| :---: | :--- | :--- | :--- |
| **1** | Wave 2 `StudioRenderPanelView` | Wave 1 `StudioRenderPolicy` | Fail-closed config, URL, key, and prompt validation before local WAV export |
| **2** | Wave 2 `EditorShell` bridge | Frozen `StemExportPort` | Hold `stemBusyTarget = "studio-render"` locally only; check disposal after every `await` |
| **3** | Wave 2 `EditorShell` bridge | Wave 1 `StudioRenderPolicy` | Verify `44 B <= wavBytes <= 16 MiB`, `<= 180s`, and monotonic `requestToken` |
| **4** | Wave 2 `ByokStudioRenderAdapter` | External BYOK Endpoint | Chunked `8 KiB` base64, header-only auth, `<= 12` same-origin polls, stripped CDN fetch |
| **5** | Wave 2 `ByokStudioRenderAdapter` | Wave 1 `StudioRenderPolicy` | Scrub secrets across all error paths; validate `<= 32 MiB` audio MIME/magic bytes |
| **6** | Wave 2 `StudioRenderPanelView` | Frozen `PlaybackControlPort` | Stop Score Samples before Studio Play; pause Studio on `StartPlayback` or `GhostAudition` |
| **7** | Wave 2 `EditorShell` snapshots | Wave 1 `StudioRenderPolicy` | Compare score revision fingerprint to surface stale badge without deleting rendered audio |
| **8** | Wave 2 `ArrangeRightInspectorView` | Wave 2 `StudioRenderPanelView` | Abort active fetch, pause audio, revoke `ObjectURL`, and clear DOM on Rehearse or `< 1024px` |

---

## 5. Ontology Delta (`docs/ontology.cue`) & Craft Alignment

### Ontology Delta Summary: Zero Edits Required

`docs/ontology.cue` is a Charter Forbidden and Protected Path and currently passes `bizwf ontology check --json` cleanly (`246` checked files, `0` diagnostics). Epic 1 adds no new ontology domains and zero cross-domain edges.

| Ontology Domain | Declared `allowed_imports` | Epic 1 Compliance |
| :--- | :--- | :--- |
| **`web_contracts`** | `[]` | Adds zero-import `studioRender.ts`, re-exported from `index.ts` |
| **`web_editor`** | `["web_contracts"]` | Adds port alias, pure policy, BYOK adapter, and lazy panel using `web_contracts` only |
| **`web_playback`** | `["web_contracts"]` | Untouched — invoked strictly via injected `StemExportPort` and `PlaybackControlPort` |
| **`web_core_client`, `web_engraver`** | `["web_contracts"]` | Untouched — zero WASM or Verovio edits |
| **`pkg/core/*`** | Pure Go stdlib | Untouched — zero symbolic AST or playback changes |

### `coding-ontology/v1` Craft Alignment (`System` Tier)

- **File-size and purity discipline (`COMPLEXITY_OVERLOAD`, `IO_IN_PURE_CORE`):** Leave `editorSession.ts` untouched at `493/500` LOC and keep `studioRenderPolicy.ts` zero-DOM around `240`–`300` LOC (`<= 500` LOC). Because `lazyStudioPanels.ts` currently stands at `497/500` LOC, Wave 2 must keep its additions compact (tight callback options, `pauseStudioRenderAudio()`, and `dispose()` delegation) and tidy redundant multiline formatting so `lazyStudioPanels.ts` remains `<= 500` LOC without adding extra loader slots.
- **Segregated consumer-owned ports (`FAT_INTERFACE`, `LEAKY_BOUNDARY`):** Declare `StudioRenderPort` as a 1-method `export type` alias in `ports.ts`, keeping exact `15` exported interfaces and zero network or provider URLs in contracts or ports.
- **Parse-don't-validate and fail-closed security:** Parse endpoint URLs with `new URL(...)`, reject embedded `user:pass@` credentials, allowlist `audio/*` MIME types with magic-byte sniffing, and scrub secrets in one shared policy helper.
- **Public-interface test oracles:** Test Wave 1 pure functions directly and test Wave 2 via injected `fetch`, `StudioRenderPort`, `StemExportPort`, `PlaybackControlPort`, and real DOM events without mocking private internals.

---

## 6. Frozen Cross-Domain Contracts

### 6.1 Wave 1: Contracts, Port Alias & Pure Domain Policy (`studio-render-contracts-and-policy`)

#### A. Provider-Neutral Studio Render Contracts (`web/src/contracts/studioRender.ts` & `index.ts`)

Zero external imports, zero hardcoded secret prefixes, and zero hardcoded cloud URLs anywhere in code or comments:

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

export const STUDIO_RENDER_MIN_WAV_BYTES = 44;
export const STUDIO_RENDER_MAX_WAV_BYTES = 16 * 1024 * 1024;
export const STUDIO_RENDER_MAX_DURATION_SEC = 180;
export const STUDIO_RENDER_MAX_PROMPT_CHARS = 1000;
export const STUDIO_RENDER_MAX_OUTPUT_BYTES = 32 * 1024 * 1024;

export interface StudioRenderConfig {
  readonly provider: StudioRenderProvider;
  readonly endpointUrl: string;
  readonly apiKey: string;
  readonly storageMode: StudioRenderStorageMode;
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

Re-export every type and constant above from `web/src/contracts/index.ts`.

#### B. Segregated Port Alias (`web/src/editor/domain/ports.ts`)

Add a single-method `export type` alias alongside `AgentBridgePort` and `BarReviewOverlayPort` — never an `export interface`, and zero cloud URL strings in JSDoc:

```ts
/** Provider-neutral BYOK studio audio-to-audio render port (type alias preserves 15 export interfaces in ports.ts) */
export type StudioRenderPort = {
  renderAudio(req: StudioRenderRequest): Promise<StudioRenderResult>;
};
```

#### C. Pure Zero-DOM Policy (`web/src/editor/domain/studioRenderPolicy.ts`)

Zero DOM/browser globals, `<= 500` LOC (target `240`–`300` LOC). Exports pure validation, scrubbing, and A/B state transitions:

- **URL & pre-flight validation:** `validateEndpointUrl(rawUrl)` uses `new URL(...)` to allow `https:` anywhere or `http:` strictly on loopback hosts (`localhost`, `127.0.0.1`, `[::1]`) while rejecting embedded `username`/`password`. `validateConfigAndPrompt(config, stylePrompt)` enforces valid provider, valid endpoint URL, non-empty prompt `<= 1000` chars, and non-empty `apiKey` for non-loopback endpoints.
- **WAV & full-request validation:** `validateWavPayload(wavBytes, durationSec, sampleRate)` enforces `44 B <= wavBytes.byteLength <= 16 MiB`, finite `0 < durationSec <= 180`, and integer `sampleRate` in `[8000..96000]`. `validateRequest(req)` composes both checks before any network call.
- **Universal secret scrubbing:** `scrubStudioRenderSecret(text, apiKey)` redacts raw `apiKey` (when trimmed length `>= 4`), `encodeURIComponent(apiKey)`, and any echoed `Authorization: ...` header fragments with `[REDACTED]`.
- **Pure render & A/B audition state machine:** Models phases (`idle`, `exporting-wav`, `rendering`, `ready`, `error`, `cancelled`), monotonic `requestToken` fencing (ignoring stale async completions), mutually exclusive `auditionTrack` (`score-samples` or `studio-render`), and score staleness via `scoreRevisionFingerprint` (derived from `snap.history.revision` and score object identity) so edits show a non-blocking stale notice while preserving downloadability.

---

### 6.2 Wave 2: BYOK Adapter, Shell Bridge & Lazy Arrange UI (`studio-render-adapter-and-lazy-ui`)

#### A. Browser-Local BYOK Audio Adapter (`web/src/editor/adapters/byokStudioRenderAdapter.ts`)

Mirrors `ByokComposeAdapter` with audio-conditioned wire framing inside a pure `StudioRenderWireCodec` plus `ByokStudioRenderAdapter implements StudioRenderPort`:

| Provider | Auth Header | Request Payload | Accepted Response Forms |
| :--- | :--- | :--- | :--- |
| **`replicate`** | `Authorization: Token <key>` | JSON (`prompt`, WAV data URI, optional `model`) + `Prefer: wait=60` | Output URL, URL array, base64, or bounded same-origin poll |
| **`fal`** | `Authorization: Key <key>` | JSON (`prompt`, WAV data URI, optional `model`) | Raw `audio/*` bytes, `audio.url`, `audio_file.url`, or base64 |
| **`custom`** | `Authorization: Bearer <key>` | JSON (`prompt`, WAV data URI, `sampleRate`, `durationSec`, `model`) | Raw `audio/*` bytes, sniffed binary, JSON URL, or base64 |

**Hard Adapter Security & Protocol Invariants:**

1. **Zero idle network:** Constructor performs zero fetches; `renderAudio(req)` runs `StudioRenderPolicy.validateRequest(req)` first and fails closed before invoking `fetch`.
2. **Chunked base64 & strict fetch flags:** Encode `wavBytes` in `8 KiB` slices (avoiding spread-argument stack overflows). Pass `credentials: "omit"`, `referrerPolicy: "no-referrer"`, header-only auth (never query parameters), and `signal: req.signal` on every fetch.
3. **Bounded same-origin polling:** When Replicate returns a pending status with `urls.get`, verify exact origin equality (`new URL(pollUrl).origin === endpointOrigin`) before sending `Authorization`, capping abortable polls at `12` retries (`ErrAsyncStillPending` on exhaustion).
4. **Stripped-auth secondary asset fetch:** When JSON returns an audio asset URL, validate its scheme (`https:` or loopback `http:`, no embedded credentials) and fetch with **zero** `Authorization` header so keys never leak to storage CDNs.
5. **DoS size caps & audio MIME/magic allowlist:** Reject base64 strings or streaming bodies exceeding `32 MiB` (`STUDIO_RENDER_MAX_OUTPUT_BYTES`) and reject `0`-byte payloads. Accept only allowlisted `audio/*` MIME types or verified magic bytes (`RIFF/WAVE`, `ID3`/MP3 frame sync, `OggS`, `fLaC`), explicitly rejecting `text/html` and `image/svg+xml`.
6. **Universal secret scrubbing:** Scrub `req.config.apiKey` across HTTP status/body errors, `TypeError` CORS/network errors, JSON parse failures, provider error fields, and secondary asset fetch failures.

#### B. ShareSheet-Independent WAV Export & Mutual-Exclusion Hooks (`web/src/editor/adapters/editorShell.ts`)

- **`EditorShellDeps`:** Add optional `readonly studioRenderPort?: StudioRenderPort;` for deterministic test injection without touching `web/src/main.ts` or `web/vite.config.ts`.
- **Direct WAV export bridge:** Add `private async exportFullScoreWavForStudioRender(): Promise<StemExportResult>` wired into `LazyStudioPanelsDeps`:
  1. Guard `this.disposed`, active `snap.score`, stem exporter availability, and `this.stemBusyTarget !== null`.
  2. Set `this.stemBusyTarget = "studio-render"` without mutating ShareSheet's `this.stemStatusText`.
  3. Lazily resolve `this.resolvedStemExporter ?? await this.deps.loadStemExporter()`, checking `this.disposed` after `await`.
  4. Compile/reuse `this.ensureCachedPlan()`, construct full-mix `StemExportRequest` preserving `snap.rehearsal.stagePositions`, `snap.rehearsal.loopBracket`, and `snap.rehearsal.tempoTrainer` at default `22050 Hz`, run `exporter.renderStem(req)`, and release `this.stemBusyTarget = null` inside `finally` before returning to the panel.
- **Bidirectional A/B audio mutual exclusion:** Pass `stopScorePlayback` (dispatches `StopRequested` and calls `this.deps.pbCtrl.stop()`) and `downloadAudioFile` (delegates to `this.deps.files.downloadTextFile(...)`) to `LazyStudioPanels`. Call `this.lazyPanels.pauseStudioRenderAudio()` inside `StartPlayback`, `SyncGhostAuditionTrack`, `VisibilityHidden`, `ConfirmReturnToStudioHome`, score load/unload, and `dispose()`.

#### C. Lazy Chunking & 3rd Inspector Tab (`lazyStudioPanels.ts`, `arrangeRightInspectorView.ts`)

- **Zero `vite.config.ts` edits & exact `7` slots:** Dynamically import `./studioRenderPanelView` and (when `deps.studioRenderPort` is absent) `./byokStudioRenderAdapter` inside `LazyStudioPanels.loadArrangeBundle()`. Keep `LazyPanelSlotName` and `LazyPanelLoaderMap` locked at exact `7` slots (`lazyStudioPanels.test.ts` stays 100% green) and keep `lazyStudioPanels.ts <= 500` LOC.
- **Backward-compatible `ArrangeRightInspectorView`:** Keep `ArrangeRightInspectorViewModel` (`activeTab: "rules" | "sound"`) unchanged so `arrangeErgonomicsViews.test.ts` stays 100% green. Add optional `studioRenderPanel` on `ArrangeRightInspectorDeps` plus local `studioTabActive` state:
  - Renders 3rd tab button (`data-testid="inspector-tab-studio-render"`, label `Studio Render`) only when attached.
  - Clicking `Studio Render` sets `studioTabActive = true` and closes Timbre cleanly (`CloseTimbrePanel`); clicking `Rules & Lint`, `Sound & Timbre`, or external `timbrePanelOpen` toggle clears `studioTabActive`.
  - Leaving Arrange, unloading a score, or rendering on viewports `< 1024px` resets `studioTabActive`, pauses studio audio, and clears panel children to `0` DOM nodes (never reparented to `floatingHost`).

#### D. Studio Render Panel, Vault Hygiene & `276px` CSS (`studioRenderPanelView.ts`, `web/src/styles/editor.css`)

- **Browser-local key vault (`jiwa.studioRender.config.v1`):** Default `storageMode` strictly to `"memory"` with zero `sessionStorage` or `localStorage` writes until opt-in. Switching modes clears prior storage slots immediately; clicking `Clear Key` wipes memory and both web storages and clears the `autocomplete="off"` password input.
- **Strict zero-`innerHTML` DOM & `data-testid` contract:** Build every element via `document.createElement` and populate text strictly with `.textContent` or `.value` (zero `innerHTML` or `insertAdjacentHTML`). Expose required hooks: `inspector-tab-studio-render`, `studio-render-panel`, `studio-render-provider`, `studio-render-endpoint`, `studio-render-key`, `studio-render-storage`, `studio-render-clear-key-btn`, `studio-render-prompt`, `studio-render-btn`, `studio-render-cancel-btn`, `studio-render-status`, `studio-render-error`, `studio-render-track-score`, `studio-render-track-studio`, `studio-render-play-btn`, `studio-render-download-btn`, and `studio-render-stale-badge`.
- **Single active `AbortController` & `ObjectURL`:** Abort in-flight requests and call `URL.revokeObjectURL(...)` deterministically on cancel, re-render, score unload, or `dispose()`. Keep raw audio bytes alongside the `Blob` for download via `BrowserFilePort`.
- **Compact `276px` 3-tab styling (`editor.css`):** Preserve `--inspector-right-width: 276px` and `.jiwa-header <= 40px`. Tighten `.jiwa-inspector-tabs` padding and add `min-width: 0`, `font-size: var(--text-xs)`, single-line ellipsis truncation, and `title` tooltips on `.jiwa-inspector-tab` so all three tabs fit cleanly without overflow.

---

## 7. 12-Factor App & 12-Factor Agent Compliance

| Principle | Architectural Enforcement |
| :--- | :--- |
| **Config (Factor III)** | Endpoints and keys are strictly user-supplied browser-local runtime inputs; zero hardcoded credentials or cloud URLs |
| **Stateless Processes (Factor VI)** | Wave 1 `studioRenderPolicy.ts` is 100% pure, deterministic, and zero-DOM; all mutable handles live in Wave 2 adapters |
| **Disposability (Factor IX)** | `dispose()`, cancel, and posture transitions deterministically abort `AbortController`, pause `<audio>`, and revoke `ObjectURL`s |
| **Small Bounded Contexts (12-FA)** | Disjoint Wave 1 -> Wave 2 file ownership lets each domain Tech Lead and SWE operate with minimal, verifiable blast radius |
| **Deterministic Oracles (12-FA)** | Every AC maps to automated Vitest, typecheck, Vite build, `bizwf ontology check`, and the frozen goal oracle script |

---

## 8. Acceptance Criteria Traceability & Mandatory Verification Gates

| AC | Wave | Primary Files | Verification Gate |
| :--- | :---: | :--- | :--- |
| **AC-1** | W1 | `contracts/studioRender.ts`, `contracts/index.ts` | `agentContracts.test.ts` + `studioRenderPolicy.test.ts` |
| **AC-2** | W1 | `editor/domain/ports.ts` | `agentContracts.test.ts`, `valueObjects.test.ts`, `soundbankManifest.test.ts` |
| **AC-3** | W1 | `editor/domain/studioRenderPolicy.ts` | `domainPurity.test.ts` (`<= 500` LOC) + `studioRenderPolicy.test.ts` |
| **AC-4** | W2 | `editor/adapters/byokStudioRenderAdapter.ts` | `byokStudioRender.test.ts` (`0` idle fetches, header-only framing) |
| **AC-5** | W2 | `editor/adapters/byokStudioRenderAdapter.ts` | `byokStudioRender.test.ts` (same-origin `<= 12` poll, stripped CDN, `32 MiB`, MIME) |
| **AC-6** | W1–W2 | `studioRenderPolicy.ts`, `byokStudioRenderAdapter.ts` | `studioRenderPolicy.test.ts` + `byokStudioRender.test.ts` (secret scrubbing) |
| **AC-7** | W2 | `editor/adapters/editorShell.ts` | `byokStudioRender.test.ts` (ShareSheet-free WAV export & short lock) |
| **AC-8** | W2 | `studioRenderPanelView.ts`, `arrangeRightInspectorView.ts`, `lazyStudioPanels.ts`, `editor.css` | `byokStudioRender.test.ts`, `arrangeErgonomicsViews.test.ts`, `lazyStudioPanels.test.ts` |
| **AC-9** | W2 | `studioRenderPanelView.ts` | `byokStudioRender.test.ts` (memory default, Clear Key, zero-`innerHTML` XSS) |
| **AC-10** | W2 | `studioRenderPanelView.ts`, `editorShell.ts` | `byokStudioRender.test.ts` (A/B mutual exclusion, stale badge, download, revoke) |
| **AC-11** | W1–W2 | `studioRenderPolicy.test.ts`, `byokStudioRender.test.ts` | `npm --prefix web run test` (`100%` green, zero regressions) |
| **AC-12** | W1–W2 | All owned files | `typecheck`, `test`, `build`, `bizwf ontology check`, goal oracle (`>= 50.0%`) |

### Mandatory Gate Commands

```bash
npm --prefix web run typecheck
npm --prefix web run test
npm --prefix web run build
bizwf ontology check --json
./scripts/goal-byok-studio-and-sustainability-oracle.sh
```

---

## 9. Architecture Standard Amendment (`04b`) Determination & Charter Compliance

- **Architecture Standard Amendment (`04b-arch-amendment.md`): Not Required.**
  - **Option B separation (`AGENTS.md §1`):** Pure Go core (`pkg/core/**`) and engraving stay untouched; browser-local audio rendering stays behind a narrow `StudioRenderPort` in `web/src/editor/`.
  - **Ontology compliance (`docs/ontology.cue`):** Zero edits required; `web_contracts` retains `allowed_imports: []` and `web_editor` imports exclusively from `web_contracts`.
  - **Existing structural locks:** `ports.ts` preserves exact `15` exported interfaces; `editorSession.ts` remains untouched at `493/500` LOC; `lazyStudioPanels.ts` preserves exact `7` loader slots and `<= 500` LOC; `web/vite.config.ts` and `web/index.html` remain untouched.
- **Charter Path Guardrails:** Every write target in Section 3 stays strictly within Charter Allowed Paths (`web/src/**`, `docs/epics/**`), with zero touches to Forbidden or Protected Paths and clean deferral of `.github/FUNDING.yml`, `README.md`, desktop sustainability rail, and Playwright E2E to Vertical Epic 2.
