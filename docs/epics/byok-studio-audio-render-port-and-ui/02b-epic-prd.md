# 02b. Epic PRD — `byok-studio-audio-render-port-and-ui`

> **Epic:** `byok-studio-audio-render-port-and-ui` (`jiwa` — Goal `byok-studio-audio-render-and-desktop-sustainability`, Vertical Epic 1 of 2)
> **Upstream Gate:** `01-destination-document.md` (`approved_by: human`, human-approved intake gate)
> **Classification:** `dev_needed: true` | `fe_needed: true` | `state_diagram_needed: true`
> **Planned Bounded Domains:** `studio-render-contracts-and-policy` (Wave 1) -> `studio-render-adapter-and-lazy-ui` (Wave 2)
> **Research Council Roster:** Product Manager, Software Architect, Security Red-Team Specialist, Protocol Architect, Domain & Boundary Auditor, Audio Audition & Lazy UI Architect

---

## In Three Sentences

Arrangers can already render clean offline audio from their scores in the browser, yet they cannot transform that exact performance into a polished studio render using their own audio model. This epic adds a provider-neutral render port, a pure fail-closed validation policy, a browser-local audio adapter, and a lazy-loaded studio panel inside the desktop Arrange inspector. Users gain A/B auditioning between live score samples and studio audio with zero server costs, zero hardcoded keys, and zero clutter for rehearsal or mobile singers.

## At-a-Glance Snapshot

| Dimension | Decision |
| :--- | :--- |
| **Goal Progress** | Raise oracle from `2/6` (`33.33%`) to `3/6` (`50.0%`) |
| **Provider Support** | Replicate, Fal.ai, and custom audio-conditioned endpoints |
| **Credential Safety** | Browser-local keys, memory default, header-only auth, scrubbed errors |
| **Port & Domain Locks** | Keep `ports.ts` at `15` interfaces and every domain file `<= 500` lines |
| **Lazy UI Airgap** | Arrange-only right inspector tab; zero DOM nodes in Rehearse or mobile |
| **Deferred to Epic 2** | Funding metadata, desktop sustainability rail, dual-viewport Playwright E2E |

---

## 1. Problem Framing, Worked Flow & Product Vision

### Problem Statement

`jiwa` already exports exact offline PCM16 audio stems from its symbolic playback plans and supports bring-your-own-key text composition. Four concrete gaps prevent arrangers from auditioning studio audio renders anchored to their scores:

1. **No provider-neutral studio render contract:** The contract layer defines no typed request, result, config, or error models for audio-to-audio rendering, and the editor port layer lacks a segregated render port.
2. **No pure validation or A/B audition policy:** No zero-DOM policy validates style prompts, endpoint schemes, remote keys, upload size ceilings, error secret scrubbing, or mutually exclusive audition state transitions.
3. **No browser-local audio-to-audio HTTP adapter:** No opt-in adapter frames Replicate, Fal.ai, and custom audio-conditioned requests with strict header authentication, safe binary or JSON response parsing, and cancellation support.
4. **No lazy Arrange panel or direct stem bridge:** Existing stem export relies on the Share Sheet being open, and the right inspector lacks a lazy studio render tab with A/B auditioning and download controls.

### Concrete Worked Example (Rendering *Ode to Joy* in Desktop Arrange)

1. **Open the Arrange inspector:** Arranger "Maya" opens *Ode to Joy* on a `1440x900` desktop workspace and clicks the `Studio Render` tab inside the right inspector.
2. **Configure a browser-local key:** Maya selects `Replicate`, verifies the HTTPS endpoint, enters her own API key with default `Memory only` storage, and types a style prompt (`"Warm cathedral chamber choir with subtle hall reverb and legato phrasing"`).
3. **Export and render safely:** Maya clicks `Render Studio Audio`. Status advances from `Exporting Score WAV...` to `Rendering Studio Audio...` with an active `Cancel` button while `jiwa` synthesizes the full-mix stem offline, checks size bounds, and posts with header-only authentication.
4. **Audition A/B without overlap:** When studio audio returns, status shows `Studio Audio Ready` and `Studio Render` becomes selectable. Maya plays the studio track, then clicks `Score Samples` mid-playback; the studio track pauses immediately before live score playback starts.
5. **Download and notice score edits:** Maya downloads the rendered file locally. When she edits a soprano chord in bar 4, a non-blocking `Score changed` badge appears inviting a fresh render while keeping the prior file downloadable.

### Target Personas

| Persona | Context | Core Need | Value Delivered |
| :--- | :--- | :--- | :--- |
| **Choir Arranger ("Maya")** | Shaping SATB arrangements on desktop | Hear studio realism anchored to exact notation | One-click WAV render, A/B audition, audio download |
| **Privacy-First Musician ("Budi")** | Using personal paid API keys in browser | Zero key leaks, zero telemetry, full control | Memory-default vault, Clear Key, fail-closed checks |
| **Choir Singer ("Tika")** | Practicing on desktop Rehearse or `390x844` phone | Clean rehearsal sheet with fast cold boot | Zero studio UI nodes, zero cold-boot network calls |

### North-Star Measurable Exit Criteria

1. **Typed Contracts & ISP Lock:** `web/src/contracts/studioRender.ts` exports all studio render DTOs and bounds constants with zero forbidden secret or cloud URL tokens. `web/src/editor/domain/ports.ts` adds `StudioRenderPort` as a single-method type alias while preserving exact `15` exported interfaces.
2. **Pure Domain Policy & `500`-Line Ratchet:** `web/src/editor/domain/studioRenderPolicy.ts` stays zero-DOM and `<= 500` lines, leaving `editorSession.ts` completely untouched at `493` lines.
3. **Fail-Closed BYOK Adapter & Lazy UI:** `ByokStudioRenderAdapter` and `StudioRenderPanelView` load lazily inside the Arrange bundle with zero `vite.config.ts` edits, exposing `studio-render-prompt` and `studio-render-btn`, A/B audition mutual exclusion, download, and zero DOM nodes in Rehearse or mobile.
4. **Verified `3/6` (`50.0%`) Goal Oracle:** TypeScript typecheck, Vitest unit suites, Vite build, `bizwf ontology check`, and `./scripts/goal-byok-studio-and-sustainability-oracle.sh` (`>= 50.0%`) all pass strictly within Charter Allowed Paths.

---

## 2. Research Council Decisions (Empirically Audited Against Live Codebase)

The Research Council audited `docs/ontology.cue`, `web/vite.config.ts`, `web/src/contracts/**`, `web/src/editor/domain/**`, `web/src/editor/adapters/**`, `web/src/playback/core/stemExporter.ts`, `web/src/styles/**`, and the live Vitest suites. Eight binding decisions resolve every security, boundary, bundle, and UI trap before Stage 4 design.

### Decision 1: Notation-Agnostic Contracts & Strict `ports.ts` ISP Gate

Three Vitest suites (`valueObjects.test.ts`, `agentContracts.test.ts`, `soundbankManifest.test.ts`) enforce exact `15` exported interfaces in `ports.ts`, and `agentContracts.test.ts` additionally rejects secret prefixes and hardcoded cloud URL prefixes in both contracts and ports.

- **Zero-import contract file:** Create `web/src/contracts/studioRender.ts` (`allowed_imports: []`) and re-export all symbols from `web/src/contracts/index.ts`. Keep zero hardcoded secret prefixes or cloud URL examples in comments or code.
- **Bounded contract constants:** Freeze `STUDIO_RENDER_MIN_WAV_BYTES = 44`, `STUDIO_RENDER_MAX_WAV_BYTES = 16 MiB` (fits `180` seconds at `22.05 kHz` stereo PCM16), `STUDIO_RENDER_MAX_DURATION_SEC = 180`, `STUDIO_RENDER_MAX_PROMPT_CHARS = 1000`, and `STUDIO_RENDER_MAX_OUTPUT_BYTES = 32 MiB`.
- **Typed DTOs and error taxonomy:** Export providers (`replicate`, `fal`, `custom`), storage modes (`memory`, `session`, `local`), audition tracks (`score-samples`, `studio-render`), error stages (`validation`, `export`, `network`, `http`, `response`, `cancelled`), `StudioRenderConfig`, `StudioRenderRequest`, `StudioRenderResult`, and `StudioRenderError`.
- **Segregated port alias:** Declare `StudioRenderPort` in `ports.ts` as an `export type` alias containing only `renderAudio(req: StudioRenderRequest): Promise<StudioRenderResult>`, preserving exact `15` exported interfaces.

### Decision 2: Pure Zero-DOM Domain Policy & Zero Edits to `editorSession.ts`

`web/src/editor/domain/editorSession.ts` sits at `493` lines under the `500`-line ceiling enforced by `domainPurity.test.ts`. Adding studio render state to the global editor session would breach that limit and couple Arrange inspector state to global score editing.

- **Leave `editorSession.ts` untouched (`0` line delta):** House all validation, secret scrubbing, and render or audition state transitions inside `web/src/editor/domain/studioRenderPolicy.ts` (target `220`–`280` lines, strictly `<= 500` lines).
- **Pure URL and input validation:** Use standard `new URL(...)` (matching `agentBridgePolicy.ts`) to allow `https:` anywhere or `http:` strictly on loopback hosts (`localhost`, `127.0.0.1`, `[::1]`). Reject embedded `user:pass@` URL credentials, empty or over-limit prompts, missing remote keys, and out-of-bounds WAV inputs before any network call.
- **Deterministic state machine & score revision tracking:** Track render phases (`idle`, `exporting-wav`, `rendering`, `ready`, `error`, `cancelled`), monotonic request tokens, and `score-samples` versus `studio-render` audition selection. Because `ScoreDTO` carries no revision counter, track staleness via an opaque revision fingerprint derived from `snap.history.revision` and score object identity.

### Decision 3: BYOK Wire Protocol Framing & Red-Team Security Controls

External audio-conditioned providers use distinct authentication headers, synchronous or asynchronous prediction flows, and either raw audio bytes or JSON asset URLs. Naive browser fetch logic risks stack overflows, cross-origin token leaks, memory exhaustion, and same-origin Blob XSS.

| Provider | Auth Header | Primary Request Body | Accepted Audio Output |
| :--- | :--- | :--- | :--- |
| **Replicate** | `Authorization: Token <key>` | JSON with prompt and WAV data URI (`Prefer: wait=60`) | Output URL, URL list, base64, or bounded same-origin poll |
| **Fal.ai** | `Authorization: Key <key>` | JSON with prompt and WAV data URI | Direct audio bytes, `audio.url`, `audio_file.url`, or base64 |
| **Custom** | `Authorization: Bearer <key>` | JSON with prompt, WAV data URI, sample rate, duration | Raw `audio/*` bytes, sniffed binary, JSON URL, or base64 |

- **Chunked base64 & strict fetch flags:** Encode WAV bytes in `8 KiB` slices (avoiding spread-argument stack overflows on files above `64 KiB`). Send every primary request with header-only auth, `credentials: "omit"`, `referrerPolicy: "no-referrer"`, and `AbortSignal`.
- **Same-origin poll guard & stripped secondary fetches:** When Replicate returns a pending status with `urls.get`, validate that the poll URL shares the exact endpoint origin before sending `Authorization`, capping retries at `12` abortable polls (`ErrAsyncStillPending` on exhaustion). When downloading an audio asset URL from JSON, validate its scheme (`https:` or loopback `http:`) and send **zero** `Authorization` header so user keys never leak to third-party storage CDNs.
- **Output DoS caps & MIME allowlist:** Enforce `32 MiB` caps before base64 decoding and while streaming download bodies. Allow only allowlisted `audio/*` MIME types or magic-byte-verified audio headers (`RIFF/WAVE`, `ID3`/MP3, `OggS`, `fLaC`), rejecting `text/html`, `image/svg+xml`, and `0`-byte responses to prevent same-origin Blob XSS.
- **Universal secret scrubbing:** Scrub raw keys, URL-encoded keys, and echoed `Authorization:` headers from every HTTP, network, CORS, JSON, provider, and secondary-fetch error string before returning or rendering.

### Decision 4: Browser-Local Key Vault & Zero-`innerHTML` Panel Hygiene

Credential handling must mirror `jiwa`'s local-first security posture while keeping Studio Render credentials isolated from Agent Studio credentials.

- **Memory-default key vault:** Store studio render configuration under its own storage key (`jiwa.studioRender.config.v1`), defaulting strictly to volatile `memory` mode with zero `sessionStorage` or `localStorage` writes until the user opts in.
- **Immediate cleanup on mode change or clear:** Switching storage modes removes prior stored entries immediately. Clicking `Clear Key` wipes in-memory state, deletes both web storage slots, and clears the password input (`autocomplete="off"`).
- **Strict XSS defense:** Never persist API keys inside `EditorSnapshot`, `.jiwa.json`, or `#s=` links. Build all panel elements with `document.createElement` and populate user or error text solely via `.textContent` or `.value` (zero `innerHTML` or `insertAdjacentHTML`).

### Decision 5: ShareSheet-Independent Offline WAV Export Bridge in `EditorShell`

Auditing `editorShell.ts` confirmed that `handleStemExport()` depends on `shareSheetSlot` being loaded and unconditionally triggers a browser download. An arranger clicking render in the right inspector has rarely opened the Share Sheet first.

- **Dedicated `EditorShell` export helper:** Add an async helper returning `Promise<StemExportResult>` directly from `EditorShell` via optional callbacks on `LazyStudioPanelsDeps`, plus optional `studioRenderPort` injection on `EditorShellDeps` for deterministic tests.
- **Shared acoustic fidelity & safe concurrency:** Lazily resolve `loadStemExporter()`, reuse `ensureCachedPlan()`, and construct a full-mix `StemExportRequest` preserving `rehearsal.stagePositions`, `rehearsal.loopBracket`, and `rehearsal.tempoTrainer` at the default `22050 Hz` sample rate.
- **Short lock scope:** Acquire `stemBusyTarget = "studio-render"` strictly during local exporter resolution and synchronous WAV rendering (never across the remote HTTP fetch), leave ShareSheet's `stemStatusText` untouched, and check disposal after every `await`.

### Decision 6: Zero `vite.config.ts` Edits & 7-Slot `LazyStudioPanels` Preservation

`web/vite.config.ts` sits outside Charter Allowed Paths, and `lazyStudioPanels.test.ts` asserts an exhaustive 7-slot loader map (`arrange`, `agentModal`, `timbrePanel`, `shareSheet`, `commandPalette`, `shortcutModal`, `emptyPreset`).

- **Dynamic import inside `loadArrangeBundle()`:** Dynamically import `studioRenderPanelView.ts` and (when no test port is injected) `byokStudioRenderAdapter.ts` inside `LazyStudioPanels.loadArrangeBundle()`. Rollup splits both modules into separate async chunks automatically with zero edits to `vite.config.ts` and zero extra slot keys.
- **Zero cold-boot & Rehearse leakage:** Because `SLOT_DEMAND.arrange` is false on Studio Home and on `#s=` Rehearse links, zero studio render JavaScript or network activity occurs outside Arrange posture, keeping the entry bundle well within its `160 KB` raw budget.

### Decision 7: Backward-Compatible 3rd Inspector Tab & `276px` Fit

`arrangeErgonomicsViews.test.ts` verifies `ArrangeRightInspectorViewModel.activeTab` (`"rules" | "sound"`), `timbrePanelOpen` synchronization, and `TimbrePanelView` reparenting in Rehearse. Meanwhile, `--inspector-right-width` is locked at `276px` by layout reserve math.

- **Preserve view model & add local tab state:** Keep `ArrangeRightInspectorViewModel` unchanged. Attach an optional `studioRenderPanel` on `ArrangeRightInspectorView` controlled by local `studioTabActive` state that renders the 3rd tab (`inspector-tab-studio-render`) only when attached.
- **Clean tab transitions & 0-DOM airgap:** Clicking `Studio Render` closes any open Timbre drawer cleanly (`CloseTimbrePanel`); clicking `Rules & Lint`, `Sound & Timbre`, or external `timbre-trigger` clears `studioTabActive`. Leaving Arrange, unloading a score, or rendering on viewports `< 1024px` resets `studioTabActive`, pauses studio audio, and clears panel children to `0` DOM nodes (never reparenting to `floatingHost`).
- **Compact `276px` tab styling:** Keep `--inspector-right-width: 276px` and `.jiwa-header` (`<= 40px`) untouched. Tighten `.jiwa-inspector-tabs` padding and add `min-width: 0`, `font-size: var(--text-xs)`, single-line ellipsis truncation, and `title` tooltips on `.jiwa-inspector-tab` so all three tabs fit without wrapping or overflow.

### Decision 8: Mutually Exclusive A/B Audition, Keyboard Isolation & Cleanup

Auditing `domFocusAdapter.ts` confirmed that `NativeControlKeyGuard` already isolates `<textarea>`, `<input type="url">`, and `<input type="password">` from canvas pitch and transport shortcuts. Two playback and cleanup contracts complete the UX:

- **Strict bidirectional mutual exclusion:** Before playing `Studio Render` audio, stop `Score Samples` (`StopRequested` plus `pbCtrl.stop()`). Before starting score playback (`StartPlayback`, `SyncGhostAuditionTrack`), backgrounding the tab (`VisibilityHidden`), loading a new score, or leaving Arrange, pause and reset `Studio Render` audio via `LazyStudioPanels`.
- **Deterministic cleanup & file download:** Maintain one `AbortController` and one active `ObjectURL` per panel; abort active requests and call `URL.revokeObjectURL(...)` on cancel, re-render, score unload, or `dispose()`. Keep raw rendered bytes alongside the `Blob` and trigger downloads through `BrowserFilePort.downloadTextFile(...)` for leak-free, testable saves.

---

## 3. Business & User Lifecycle (State Model)

Two user-facing lifecycles govern this epic's behavior: **Studio Render Request & Fail-Closed Pipeline Lifecycle** and **A/B Audition & Mutual-Exclusion Playback Lifecycle**. Internal wire codecs, DOM views, and chunk loaders belong to Stage 4 TRD-I and Stage 5 TRD-II.

![Business & User Lifecycle](./diagrams/02b-state-lifecycle.excalidraw.svg)

*Canonical editable Excalidraw source: [02b-state-lifecycle.excalidraw](./diagrams/02b-state-lifecycle.excalidraw)*

### Key Lifecycle Invariants

1. **Single In-Flight Render & Fail-Closed Pre-Flight:** At most one render runs at a time, and invalid prompts, unsafe URLs, missing remote keys, or oversized scores fail closed with actionable redacted feedback before any network bytes leave the browser.
2. **Strict A/B Audio Mutual Exclusion:** `Score Samples` and `Studio Render` never play simultaneously; switching tracks while playing halts the active track before starting the other, and natural end or tab hide returns cleanly to `Stopped`.
3. **Staleness Visibility & Deterministic Teardown:** Editing the score marks prior studio audio as stale while preserving audition and download until re-rendered; cancelling, switching to Rehearse, returning to Studio Home, or closing the editor aborts in-flight work and releases temporary audio memory.

---

## 4. Prioritized User Stories (`US-1` – `US-6`)

| ID | Priority | Wave | User Story |
| :--- | :---: | :---: | :--- |
| **US-1** | **P0** | Wave 1 | Define provider-neutral studio render contracts and an ISP-safe port |
| **US-2** | **P0** | Wave 1 | Enforce pure fail-closed validation, secret scrubbing, and A/B state policy |
| **US-3** | **P0** | Wave 2 | Send browser-local BYOK audio requests to Replicate, Fal.ai, or custom endpoints |
| **US-4** | **P0** | Wave 2 | Export full-mix score WAV directly from Arrange without opening Share Sheet |
| **US-5** | **P0** | Wave 2 | Audition Score Samples vs. Studio Render mutually exclusively with stale notices |
| **US-6** | **P0** | Wave 2 | Download rendered studio audio while keeping Rehearse and mobile airgapped |

---

## 5. Numbered Falsifiable Acceptance Criteria (`AC-1` – `AC-12`)

Every criterion below is strictly pass or fail and defines the verification contract for `qa-agent` (`03c-test-fixtures.md`) and `seit-agent` (`07-working-tool.md`).

- **AC-1 (US-1 — Typed Contracts & Zero Secret Tokens):** `web/src/contracts/studioRender.ts` has zero external imports, exports all Studio Render types and bounds constants (`44 B` min WAV, `16 MiB` max WAV, `180s` max duration, `1000`-char prompt, `32 MiB` max output), is re-exported from `web/src/contracts/index.ts`, and contains zero forbidden secret prefixes or hardcoded cloud URLs.
- **AC-2 (US-1 — Locked `15`-Interface `ports.ts` ISP Gate):** `web/src/editor/domain/ports.ts` declares `StudioRenderPort` as a 1-method `export type` alias with zero cloud URLs or secret prefixes in code or comments, keeping `agentContracts.test.ts`, `valueObjects.test.ts`, and `soundbankManifest.test.ts` green at exact `15` exported interfaces.
- **AC-3 (US-2 — Pure `<= 500`-Line Domain Policy & Untouched `editorSession.ts`):** `web/src/editor/domain/studioRenderPolicy.ts` passes `domainPurity.test.ts` (`<= 500` lines, zero DOM or browser globals), leaves `editorSession.ts` untouched at `493` lines, validates prompts, URLs (`https:` or loopback `http:`, no embedded credentials), remote keys, and WAV size or duration ceilings, scrubs secrets, and models pure render and A/B audition transitions including score revision staleness.
- **AC-4 (US-3 — Zero Idle Network & Header-Only BYOK Framing):** `web/src/editor/adapters/byokStudioRenderAdapter.ts` makes `0` network calls on construction or idle, validates requests before `fetch`, encodes WAV payloads via chunked base64 data URIs, and frames `replicate`, `fal`, and `custom` requests with header-only authentication, `credentials: "omit"`, `referrerPolicy: "no-referrer"`, and `AbortSignal`.
- **AC-5 (US-3 — Red-Team URL, Polling, DoS & MIME Defenses):** `ByokStudioRenderAdapter` rejects unsafe endpoint or audio URLs, enforces exact same-origin validation and a `12`-poll cap on Replicate `urls.get`, strips `Authorization` on secondary audio asset downloads, enforces `32 MiB` decode and streaming caps, and rejects non-audio MIME types or `0`-byte payloads.
- **AC-6 (US-3 — Universal Secret Scrubbing):** Injecting a synthetic key into HTTP bodies, status text, `TypeError` network failures, provider error fields, or secondary download errors never exposes the raw or URL-encoded secret in any returned error message or rendered panel alert.
- **AC-7 (US-4 — ShareSheet-Independent WAV Export Bridge):** `EditorShell` exposes a ShareSheet-independent full-mix offline WAV export helper wired into `LazyStudioPanels` that resolves `loadStemExporter()`, uses `ensureCachedPlan()`, preserves rehearsal stage or loop or tempo settings, holds `stemBusyTarget` only during local WAV export, leaves ShareSheet status untouched, and checks disposal after every `await`.
- **AC-8 (US-5 & US-6 — Lazy Arrange-Only Tab, `data-testid` Contract & Airgap):** `studioRenderPanelView.ts` and `byokStudioRenderAdapter.ts` load dynamically inside `LazyStudioPanels.loadArrangeBundle()` with zero `vite.config.ts` edits and exact `7` loader slots preserved. The panel mounts strictly inside `.jiwa-right-inspector` (`276px` width preserved, `.jiwa-header <= 40px`), exposes all required test hooks (`inspector-tab-studio-render`, `studio-render-prompt`, `studio-render-btn`, provider, endpoint, key, storage, clear, cancel, status, error, A/B buttons, play, download, stale badge), and renders `0` child DOM nodes in Rehearse posture or viewports `< 1024px`.
- **AC-9 (US-2 & US-5 — Vault Hygiene, Keyboard Safety & Zero-`innerHTML`):** The panel defaults credentials to `memory` storage (zero web-storage writes until opt-in), wipes memory and both web storages on `Clear Key`, builds DOM strictly without `innerHTML` or `insertAdjacentHTML` (verified against `<img src=x onerror=...>` payloads), and keeps text inputs isolated from canvas shortcuts.
- **AC-10 (US-5 & US-6 — Mutual-Exclusion A/B Audition, Staleness, Download & Cleanup):** Playing `Studio Render` stops `Score Samples` first, starting `Score Samples` or leaving Arrange or hiding the tab pauses `Studio Render`, score edits surface `studio-render-stale-badge`, `studio-render-download-btn` saves audio via `BrowserFilePort`, and cancel or re-render or `dispose()` aborts active requests and revokes previous `ObjectURL`s.
- **AC-11 (US-1..US-6 — Comprehensive Vitest Coverage & Zero Regressions):** `web/src/editor/domain/__tests__/studioRenderPolicy.test.ts` and `web/src/editor/adapters/__tests__/byokStudioRender.test.ts` cover all validation, scrubbing, wire framing, polling, security, vault, XSS, inspector tab, lazy loading, stem piping, A/B audition, and disposal behaviors while `arrangeErgonomicsViews.test.ts` and `lazyStudioPanels.test.ts` remain `100%` green.
- **AC-12 (Goal Oracle Advancement & Charter Path Guardrails):** `npm --prefix web run typecheck`, `npm --prefix web run test`, `npm --prefix web run build`, `bizwf ontology check`, and `./scripts/goal-byok-studio-and-sustainability-oracle.sh` (`>= 50.0%`, `3/6` checks passing) succeed cleanly, and every modified file stays strictly within Charter Allowed Paths (`web/src/**`, `docs/epics/**`), with zero edits to forbidden or protected files.

---

## 6. System Boundaries, NFRs & 12-Factor Constraints

### Option B Bounded Domain Architecture

All code changes stay strictly inside `web/src/contracts/**`, `web/src/editor/**`, and `web/src/styles/editor.css`, leaving Go core (`pkg/core/**`), engraving, playback, `web/vite.config.ts`, `web/index.html`, and `docs/ontology.cue` untouched.

| Wave | Bounded Domain | Owned Paths | Key Deliverables |
| :---: | :--- | :--- | :--- |
| **Wave 1** | `studio-render-contracts-and-policy` | `contracts/{studioRender,index}.ts`, `editor/domain/{ports,studioRenderPolicy}.ts`, `studioRenderPolicy.test.ts` | Typed DTOs, `StudioRenderPort` alias, pure validation, scrubbing, A/B state machine |
| **Wave 2** | `studio-render-adapter-and-lazy-ui` | `editor/adapters/{byokStudioRenderAdapter,studioRenderPanelView,arrangeRightInspectorView,lazyStudioPanels,editorShell}.ts`, `styles/editor.css`, `byokStudioRender.test.ts` | BYOK HTTP adapter, ShareSheet-free stem bridge, lazy Arrange UI, A/B audition, unit suite |

### Quantified Non-Functional Requirements (NFRs)

| Category | Metric | Target | Hard Ceiling |
| :--- | :--- | :--- | :--- |
| **Goal Oracle** | `goal-byok-studio-and-sustainability-oracle.sh` | `3/6` checks (`50.0%`) | `>= 50.0%` (`checks 1, 2, 4` pass) |
| **Upload Bounds** | Input WAV size and duration | `22.05 kHz` full mix | `<= 16 MiB` and `<= 180s` |
| **Output Bounds** | Rendered audio size | Validated `audio/*` Blob | `<= 32 MiB`, `<= 12` polls |
| **Domain Purity** | `studioRenderPolicy.ts` / `editorSession.ts` | `~250` / `493` lines | `<= 500` lines each, zero DOM |
| **Port Stability** | `ports.ts` exported interfaces | `15` interfaces + `1` alias | Exact `15` exported interfaces |
| **UI & Bundle** | Header height, entry JS, Rehearse DOM | `<= 40px`, `~117 KB`, `0` nodes | `<= 40px`, `<= 160 KB` raw, `0` nodes |

### Build-vs-Buy & 12-Factor App Constraints

- **Build vs. Buy:** Reuse `jiwa`'s existing offline `StemExportPort`, `BrowserFilePort`, `ArrangeRightInspectorView`, and `LazyStudioPanels` alongside native Web Platform APIs (`fetch`, `AbortController`, `Blob`, `HTMLAudioElement`) with zero new npm dependencies and zero bundled neural weights.
- **Config, Purity & Graceful Shutdown (`12-Factor III, VI, IX`):** All endpoints and credentials remain user-supplied runtime config (memory default, opt-in browser storage, zero backend proxy); domain policy stays stateless and pure; disposal deterministically aborts network requests, halts audio playback, and revokes Blob URLs.
- **Charter Guardrails:** Zero edits to `pkg/core/**`, `web/vite.config.ts`, `web/index.html`, `docs/ontology.cue`, `.github/FUNDING.yml`, `README.md`, `scripts/goal-byok-studio-and-sustainability-oracle.sh`, `scripts/goal-verify.sh`, `testdata/corpus/**`, `.bizwf/goals/**`, or `.github/workflows/**`.
