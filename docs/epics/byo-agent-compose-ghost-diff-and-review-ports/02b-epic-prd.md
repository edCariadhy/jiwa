# 02b. Epic PRD — `byo-agent-compose-ghost-diff-and-review-ports`

> **Epic:** `byo-agent-compose-ghost-diff-and-review-ports` (`jiwa` — Goal `agent-mcp-byo-and-review-ports`, Vertical Epic 3 of 4)  
> **Upstream Gate:** `01-destination-document.md` (`approved_by: goal-charter:agent-mcp-byo-and-review-ports`, human charter approved)  
> **Classification:** `dev_needed: true`, `fe_needed: true`, `state_diagram_needed: true`  
> **Planned Bounded Domains:** `agent-contracts` (Wave 1), `wasm-mcp-client` (Wave 1), `editor-agent-domain` (Wave 2), `editor-agent-ui` (Wave 3), `agent-e2e-verify` (Wave 4)  
> **Research Council Roster:** Product Manager, Software Architect, Editor Domain & ISP Architect, Ghost-Diff & Audio A/B Specialist, BYO-Agent Security & Overlay UX Specialist, Security Red-Team Reviewer

---

## In Three Sentences

Arrangers using Jiwa in the browser cannot yet collaborate with an external AI assistant or inspect bar-level scan feedback without risking silent score corruption. This epic adds an Arrange-only prompt-and-reply modal, optional browser-local API key compose, translucent ghost-note preview with before-and-after audio audition, and a read-only bar-review overlay backed by the browser WebAssembly tool router. Keeping every check fail-closed, offline by default, and hidden in Rehearse mode protects live scores and completes the goal oracle.

## At-a-Glance Snapshot

| Dimension | Decision |
| :--- | :--- |
| **Goal Progress** | Advance the agent-MCP oracle from `5/7` (`71.43%`) to `7/7` (`100.0%`) |
| **Header & Airgap** | Add Agent trigger inside Group 5; zero visible nodes in Rehearse |
| **Validation Engine** | Stateless browser MCP router (`__jiwaMcp`); never mutates live score early |
| **Preview & Audio** | Translucent ghost-note overlay with Original vs. Proposed audio toggle |
| **Review Extension** | Read-only bar badge slot with sanitized offline crop image popover |
| **Core Guardrails** | Zero `pkg/core` edits, zero backend proxy, zero hardcoded keys or URLs |

---

## 1. Problem Framing, Worked Flow & Product Vision

### Problem Statement

Epics 1 and 2 shipped the pure Go MCP router (`pkg/mcp`), the browser WebAssembly bridge (`globalThis.__jiwaMcp`), and static discovery manifests (`llms.txt` and `ai.json`), bringing the goal oracle to `5/7` (`71.43%`). Arrangers working in the web editor still hit three blockers:

1. **No safe external agent loop:** Users cannot export a self-contained prompt with their current score and active lint issues, nor validate a pasted reply before mutating the active editor session.
2. **No visual or audio preview before commit:** Applying an untrusted edit directly destroys arranger trust. Musicians need to see proposed note changes translucently over the sheet, audition Original versus Proposed audio, and undo an accepted change cleanly.
3. **No open bar-review overlay slot:** External optical recognition or review tools have no narrow, provider-agnostic port to attach bar-level notes and cropped scan comparisons without locking Jiwa to a commercial vendor or cluttering Rehearse mode.

### Concrete Worked Example (Arranger Collaborating with an External Agent)

1. **Open the bridge in Arrange mode:** Choir arranger Budi opens the 8-bar *Abide With Me* demo in Arrange posture. The top bar stays `36px` tall with `6` control groups, and he clicks the Agent button inside Group 5 (or picks it from the command palette).
2. **Copy a self-contained prompt packet:** Budi types `"Raise the opening Soprano note by two steps and brighten tempo to 112 BPM"` and clicks Copy Prompt. Jiwa copies a compact packet containing his instruction, the single-line `.jiwa.json` snapshot, active choral lint diagnostics, and the strict JSON reply rules.
3. **Catch a bad reply without harm:** Budi pastes a broken reply from his assistant and clicks Apply. The stateless WebAssembly router rejects it before touching the live score, leaves his draft text intact, and offers a one-click Copy Error button so his assistant can fix the JSON.
4. **Preview and audition the valid reply:** Budi pastes the corrected two-command JSON reply and clicks Apply. Translucent ghost-note markers appear over bar 1 without dirtying the score; he toggles the Audition button to compare Original (`96 BPM`) against Proposed (`112 BPM`), then clicks Accept to commit atomically (and confirms one Undo reverts both changes cleanly).
5. **Inspect bar review feedback and rehearse cleanly:** An external review tool pushes three bar-level review items with a local scan crop onto the read-only review port, displaying clickable bar badges in Arrange posture. When Budi switches to Rehearse posture, every agent control, ghost marker, audition bar, and review badge disappears immediately with zero visible nodes left behind.

### Target Personas

| Persona | Environment | Core Job-to-Be-Done | Epic 3 Value Delivered |
| :--- | :--- | :--- | :--- |
| **Choir Arranger ("Budi")** | Desktop browser in Arrange posture | Collaborate with any external AI safely without losing undo or trust | Copy Prompt, fail-closed Paste, Ghost-Note Diff, A/B Audition |
| **Power Arranger (BYOK)** | Browser with personal API key | Run direct model requests from the browser with zero server proxy | Optional memory-first BYOK sender over user-supplied endpoint |
| **Review Tool Builder** | External OMR or QA extension | Display bar findings and cropped source scans without vendor lock-in | Read-only `BarReviewOverlayPort` with sanitized crop popover |
| **Choir Singer ("Sari")** | Rehearse posture or `#s=` link | Practice calmly with zero editing or AI distractions on screen | Strict `0`-node Rehearse posture airgap and Original audio lock |

### North-Star Measurable Exit Criteria

1. **Oracle Completion (`7/7` = `100.0%`):** `./scripts/goal-agent-mcp-oracle.sh` passes all seven checks (`BIZWF_ORACLE_METRIC=100.0`, `threshold_ok=True`) and `./scripts/goal-verify.sh` passes with zero regressions.
2. **Offline-First & Security Integrity:** Booting, editing, copying prompts, validating replies, previewing diffs, auditioning audio, rendering bar crops, and running offline Playwright tests trigger `0` external network requests and leave `0` hardcoded secrets or cloud URLs in `web/src`.
3. **Architecture & Pure-Core Invariants:** Zero edits to `pkg/core/**` or Forbidden Paths, `web/src/editor/domain/ports.ts` keeps exactly `15` `export interface` blocks, and every file in `web/src/editor/domain/*.ts` stays `<= 500` lines and passes purity checks.

---

## 2. Research Council Decisions (Resolving All 10 Empirical Traps)

Every decision below comes from a direct codebase audit by the three specialist reviewers across `web/src/contracts`, `web/src/core-client`, `web/src/editor`, `web/src/playback`, `web/e2e`, `pkg/mcp`, and `cmd/jiwa-wasm`.

### Decision 1: Exact 15-Interface ISP Preservation & Pure Domain Headroom

- **Type aliases for new ports:** `valueObjects.test.ts` regex-counts `export interface` blocks in `web/src/editor/domain/ports.ts` and fails unless the count is strictly `15` (`<= 4` methods each). Declare `AgentBridgePort` (3 methods) and `BarReviewOverlayPort` (4 methods) as `export type` aliases, following `TimbreStoragePort` and `RulePackPort`.
- **Keep `editorSession.ts` under 500 lines:** `editorSession.ts` is currently `482` split lines against a hard `500`-line ratchet in `domainPurity.test.ts`. Extract the 9 navigation handlers into `navigationPolicy.ts` (`-54` lines), then place all new logic into dedicated policy modules (`agentBridgePolicy.ts`, `ghostDiffPolicy.ts`, `barReviewPolicy.ts`), keeping `editorSession.ts` around `455` lines.
- **Domain purity string hygiene:** `domainPurity.test.ts` scans raw source including comments and string literals for banned words such as `document` and `window`. Prompt templates and comments inside `web/src/editor/domain/*.ts` must use neutral terms like `"score JSON"`, `"score payload"`, and `"host"`, keeping `globalThis.__jiwaMcp`, `fetch`, and storage strictly in `core-client` and `adapters`.

### Decision 2: Stateless Browser `WasmMcpClient` Isolation

- **Zero live-session pollution:** `WasmScoreCoreClient` wraps the mutable editor bridge (`globalThis.__jiwaCore`). Add a separate `WasmMcpClient` in `web/src/core-client/` that calls `globalThis.__jiwaMcp.handleMcpRequest` (already mounted before `__jiwaCore` in the same WASM instance).
- **Two-tier error handling and payload guard:** Check UTF-8 byte length against the `32 MiB` ceiling before invoking WASM, guard bridge availability and disposal (`-32603`), distinguish JSON-RPC protocol errors from MCP tool domain errors (`isError: true`), and return typed discriminated results.
- **Custom rule-pack follow-up:** In `pkg/mcp/tools.go`, `dispatch_commands` only resolves built-in rule pack names. When the active pack is a custom user JSON pack, pass `"none"` to `dispatch_commands` and follow up statelessly with `lint_score` using `customJson`.

### Decision 3: Chrome Detox Group 5 & Dedicated `"AgentModal"` Focus Scope

- **Preserve header budget:** Mount `[data-testid="agent-bridge-btn"]` inside existing Group 5 (`paletteGroup`) of `ChromeHeaderView` alongside `Cmd+K` and `Timbre`. Keep `.jiwa-header` height `<= 40px` (`36px` target) and `.jiwa-header-control` count locked at `6`, and add an entry to `CommandPaletteView`.
- **Prevent keyboard shortcut leaks:** `domFocusAdapter.ts` excludes checkboxes from text-input suppression and forwards plain `Space` and modifier shortcuts from selects and buttons to the canvas. Add `"AgentModal"` to `FocusScope` so every input, checkbox, select, and button inside the modal fires `0` canvas or transport shortcuts while `Escape` cleanly closes the modal and returns focus to the sheet.

### Decision 4: Self-Contained Prompt Packet & Fail-Closed Paste Parsing

- **Deterministic prompt packet:** Clicking `[data-testid="agent-copy-prompt-btn"]` builds a compact packet containing the user instruction, single-line `.jiwa.json` v2.0 score snapshot, active rule-pack name and diagnostics, and the strict JSON reply contract aligned with `llms.txt` and `ai.json`.
- **Resilient clipboard UX:** Populate a readonly preview area synchronously before calling `copyToClipboard`. When clipboard access is unavailable in headless or restricted contexts, auto-expand the preview area and report a polite fallback status without throwing.
- **Fail-closed reply parsing:** Accept raw JSON or a single fenced JSON code block extracted via linear index scanning (no backtracking regex). Support bare command arrays (`1..1024` commands), wrapped `{ commands: [...] }` objects, and full v1.0 or v2.0 score objects; reject everything else fail-closed before calling WASM.
- **Non-destructive error feedback:** On syntax, protocol, or domain validation failure, leave the live score and undo stack untouched, keep the user's pasted text intact, and display a structured error block (`role="alert"`) with a Copy Error action formatted for pasting back to the assistant.

### Decision 5: Honest Single-Step Undo for Command Arrays vs. Full-Score Proposals

- **Command arrays use native atomic `BatchCommand`:** Applying `1..1024` validated commands via `coreCmd.dispatch` (`BatchCommand`) creates one native undo entry, preserves all prior undo history, supports Redo, and marks the score dirty.
- **Full-score JSON uses a TS 1-step rollback boundary:** Auditing `pkg/core/session` showed that `loadJson` resets the Go session undo stack. Without modifying `pkg/core/**`, accepting a full-score proposal records `{ beforeScore, afterScore }` in `EditorSession` and commits via a dedicated `"ghost-accept"` origin (preserving rehearsal mix and loop settings).
- **Clear rollback semantics:** Pressing Undo immediately after a full-score accept restores `beforeScore` (and Redo re-applies `afterScore`). When prior native undo history exists, the Ghost-Diff bar shows a non-blocking notice stating that full-score replacement resets earlier undo history while keeping 1-step Undo for the proposal itself.

### Decision 6: Beat-Keyed Ghost-Note Diff Geometry & Page Virtualization

- **Key diffs by rational beat position, not `eventId`:** Core edits and auto-rest normalization mint new event IDs. Compare Original and Proposed scores by `(partKey, staffId, measureId, voiceSlot, rationalOffset, graceOrdinal)` to classify `added`, `modified`, and `removed` pitched events while ignoring unchanged rests.
- **Zero-re-engrave SVG projection:** Look up `StaffHitBox` by `(staffId, pageIndex, systemIndex)` (never omitting `systemIndex` on multi-system pages) to compute exact clef-aware diatonic Y positions and ledger lines, reusing aligned beat `anchorX` or interpolating within `[contentStartX, contentEndX]`.
- **Edge-case handling:** Render appended measures beyond `RenderedScore` as a dashed `+N bars` stub after the final bar, render removed measures as shaded strike-through overlays, surface added parts or header changes as summary chips in the floating bar, and cache the latest overlay models inside `SheetViewport` so lazy page hydration on long scores replays ghost markers.
- **Pointer layer split:** Keep `.jiwa-overlay` SVG strictly `pointer-events: none` for translucent ghost geometry, and mount the interactive Ghost-Diff floating bar (`z-index: 36`) and Bar-Review badges and popover as pointer-enabled HTML layers.

### Decision 7: Safe A/B Playback Audition & Centralized Audio Teardown

- **Explicit playback source tracking:** Track `loadedPlanSource` (`"original"`, `"proposed"`, or `null`) and `activeAuditionTrack` (`"original"` or `"proposed"`) in `EditorShell`. Feed the active track's plan to both `OverlayProjector` and `PlayheadInterpolationStrategy` so playhead motion matches the auditioned audio.
- **Deterministic A/B toggle:** Clicking `[data-testid="ghost-diff-audition-btn"]` unlocks audio synchronously on user gesture, wraps MCP `compile_playback` plan loading in error handling, starts via `loadPlan` plus clamped `play(fromSec)` when stopped or paused, and uses `hotSwapPlan` when toggling live during playback (safely handling length or tempo differences).
- **Zero-leak teardown guard:** Execute a single `teardownGhostDiffAudio` path on Accept (before dispatching the commit), Cancel, Rehearse switch, score load, manual Undo or Redo, and `dispose()`. This stops playback if auditioning Proposed, resets `activeAuditionTrack` to `"original"`, invalidates cached plan flags, and clears all ghost overlays so Proposed audio can never leak into Rehearse mode.

### Decision 8: Zero-Secret Browser-Local BYOK Compose

- **Protocol selector with zero hardcoded cloud URLs:** Provide a collapsible BYOK drawer selecting only the wire protocol (`openai-compatible`, `gemini`, or `anthropic`). Endpoint URL, model name, and API key start empty and are entered strictly by the user; reject any endpoint scheme other than `https:` or loopback `http://localhost` and `http://127.0.0.1`.
- **Zero forbidden secret tokens:** Never embed credential prefixes or commercial cloud domains anywhere in `web/src/**`, including comments or input placeholders.
- **Memory-only default and safe headers:** Store keys in JS memory by default with optional explicit `sessionStorage` or `localStorage` opt-in and a one-click Clear Key button. Pass Gemini keys via the `x-goog-api-key` header (never query strings), set `credentials: "omit"` and `referrerPolicy: "no-referrer"`, never log or serialize keys, and pipe every BYOK reply through the same fail-closed MCP validation and Ghost-Note Diff flow.
- **Graceful CORS and offline handling:** Never issue network requests until the user explicitly clicks Send; catch browser CORS or offline `TypeError` failures cleanly without exposing keys and direct the user back to Copy Prompt plus Paste & Apply.

### Decision 9: Sanitized Provider-Agnostic `BarReviewOverlayPort`

- **Narrow read-only contract:** Map `measureId` to `{ severity: "info" | "warning" | "error", message: string, cropImageUrl?: string, sourceLabel?: string }` with zero commercial provider fields. Mount a frozen read-only extension hook (`window.__jiwaExtensions.barReview`) in the adapter layer alongside optional `EditorShell` dependency injection.
- **Strict XSS and SSRF defense:** Render all review text strictly via `textContent` (zero `innerHTML`) and validate `measureId` against the current score before positioning badges. Allow `cropImageUrl` strictly for offline-safe `data:image/png`, `data:image/jpeg`, `data:image/webp`, `data:image/gif`, `data:image/svg+xml`, and `blob:` URIs rendered exclusively inside `<img referrerpolicy="no-referrer">`; reject `http:`, `https:`, `javascript:`, and `data:text/html`.

### Decision 10: Rehearse Posture Strict `0`-Node Airgap

- **Immediate teardown on posture switch or `#s=` boot:** Switching to Rehearse or opening a read-only rehearsal hash link hides `[data-testid="agent-bridge-btn"]`, closes the BYO-Agent modal and resets `focusScope` to `"Canvas"`, tears down Ghost-Diff SVG markers and the HTML audition bar (`replaceChildren()`), restores Original playback, dismisses any Bar-Review popover, and removes all `[data-testid="bar-review-badge"]` DOM nodes (`count === 0`).

---

## 3. Business & User Lifecycle (State Model)

Three coupled user-facing lifecycles govern this epic: **BYO-Agent & BYOK Compose Modal**, **Ghost-Note Diff & A/B Audition**, and **Bar-Level Review & Crop Overlay**, all unified under the **Rehearse Posture Airgap**. Technical handoffs and internal reducers stay deferred to Stage 4 TRD-I and Stage 5 TRD-II.

![Business & User Lifecycle](./diagrams/02b-state-lifecycle.excalidraw.svg)

*Canonical editable Excalidraw source: [02b-state-lifecycle.excalidraw](./diagrams/02b-state-lifecycle.excalidraw)*

### Key Lifecycle Invariants

1. **Arrange-Only Entry & Focus Lock:** Opening the BYO-Agent modal is permitted only in Arrange posture with a loaded score and locks `focusScope` to `"AgentModal"`, blocking `100%` of canvas shortcuts until Close or `Escape`.
2. **Fail-Closed Validation Gate:** Both Paste & Apply and optional BYOK Compose pass through stateless WASM validation before entering Ghost-Note Diff; any error stays inside the modal with `0` live score mutations.
3. **Preview Before Commit:** Valid proposals never mutate `__jiwaCore` directly. Users inspect translucent ghost markers, toggle Original versus Proposed playback audition, and explicitly choose Accept (atomic undoable commit) or Reject.
4. **Universal Rehearse Airgap:** Switching to Rehearse posture from any modal, preview, audition, or crop-popover state immediately clears all agent, diff, and bar-review UI nodes (`0` visible) and restores Original playback.

---

## 4. Frozen Contracts & Extension Ports

### Open Extension Ports (`web/src/editor/domain/ports.ts` — `export type` Aliases)

| Port Type Alias | Methods (`<= 4`) | Responsibility |
| :--- | :---: | :--- |
| **`AgentBridgePort`** | `validateReply`, `compileProposedPlayback`, `composeWithByok?` | Stateless MCP reply validation, Proposed playback compilation, opt-in BYOK fetch |
| **`BarReviewOverlayPort`** | `getReviews`, `setReviews`, `clear`, `subscribe` | Read-only bar-level review items and sanitized crop overlay store |

### Required Interactive Test IDs (Oracle Checks 6 & 7)

| Test ID | Layer | Visibility Rule |
| :--- | :--- | :--- |
| `agent-bridge-btn` | Header Group 5 (`paletteGroup`) | Arrange posture with score loaded; hidden in Rehearse |
| `agent-copy-prompt-btn` | BYO-Agent Modal | Visible while modal is open in Arrange posture |
| `agent-reply-input` | BYO-Agent Modal | Textarea preserving raw or fenced JSON across errors |
| `agent-apply-btn` | BYO-Agent Modal | Triggers fail-closed stateless WASM validation |
| `ghost-diff-audition-btn` | Floating Ghost-Diff Bar | Visible during Ghost-Diff preview; toggles Original/Proposed |
| `ghost-diff-accept-btn` | Floating Ghost-Diff Bar | Visible during Ghost-Diff preview; commits atomically |
| `bar-review-badge` | Sheet HTML Review Layer | Visible per reviewed measure in Arrange; `0` nodes in Rehearse |

---

## 5. Prioritized User Stories (`US-1` – `US-6`)

| ID | Priority | Owning Domains | User Story |
| :--- | :---: | :--- | :--- |
| **US-1** | **P0** | `editor-agent-ui`, `editor-agent-domain` | **Arrange-Only Entry & Chrome Detox:** Open the BYO-Agent modal from Header Group 5 or `Cmd+K` with header height `<= 40px`, `<= 6` control groups, and zero keyboard shortcut leaks. |
| **US-2** | **P0** | `editor-agent-domain`, `wasm-mcp-client`, `editor-agent-ui` | **Prompt Packet & Fail-Closed Paste:** Copy a self-contained score and lint prompt packet and validate pasted JSON replies statelessly via WASM with copyable errors and zero score corruption on failure. |
| **US-3** | **P0** | `agent-contracts`, `editor-agent-ui` | **Optional Browser-Local BYOK Compose:** Optionally invoke a user-supplied OpenAI-compatible, Gemini, or Anthropic endpoint directly from the browser with memory-only key default and zero backend proxy. |
| **US-4** | **P0** | `editor-agent-domain`, `wasm-mcp-client`, `editor-agent-ui` | **Ghost-Note Diff & A/B Audition:** Inspect translucent added, modified, and removed note markers over the score, toggle Original versus Proposed audio audition, and commit atomically with single-step Undo. |
| **US-5** | **P0** | `agent-contracts`, `editor-agent-domain`, `editor-agent-ui` | **Bar-Level Review & Crop Overlay Port:** Render provider-agnostic review badges per measure with a safe, offline-only cropped source-scan comparison popover. |
| **US-6** | **P0** | `editor-agent-domain`, `editor-agent-ui`, `agent-e2e-verify` | **Strict Rehearse Airgap & Offline Verification:** Hide and remove all agent, ghost-diff, and bar-review UI nodes in Rehearse posture and prove all flows offline via Playwright. |

---

## 6. Numbered Falsifiable Acceptance Criteria (`AC-1` – `AC-14`)

Every criterion below is strictly pass or fail and serves as the independent specification for `qa-agent` (`03c-test-fixtures.md`) and `seit-agent` (`07-working-tool.md`).

- **AC-1 (US-1 — Chrome Detox Header & `Cmd+K` Entry):** `[data-testid="agent-bridge-btn"]` renders inside Group 5 (`paletteGroup`) in Arrange posture while keeping `.jiwa-header` height `<= 40px` and `.jiwa-header-control` count `<= 6`. `CommandPaletteView` lists an entry opening the same modal, and both triggers are hidden in Rehearse posture and `#s=` read-only links.
- **AC-2 (US-1 — `"AgentModal"` Focus Isolation):** Opening the BYO-Agent modal enters `focusScope: "AgentModal"`. Typing `a`–`g`, `Space`, `\`, or `Cmd+Z` across text inputs, textareas, checkboxes, selects, and buttons inside the modal fires `0` canvas edits, transport toggles, or posture switches; pressing `Escape` closes the modal and restores focus to `.jiwa-sheet`.
- **AC-3 (US-2 — Self-Contained Prompt Packet & Clipboard Fallback):** Clicking `[data-testid="agent-copy-prompt-btn"]` generates a deterministic packet containing the user instruction, compact `.jiwa.json` v2.0 score snapshot, active rule-pack lint diagnostics, and strict JSON reply contract. When clipboard APIs succeed it announces copy confirmation; when unavailable it auto-expands a readonly preview textarea without throwing.
- **AC-4 (US-2 — Fail-Closed Stateless Validation & Copyable Errors):** Submitting malformed JSON, empty input, oversized payloads (`> 32 MiB`), `> 1024` commands, or domain-invalid commands via `[data-testid="agent-reply-input"]` and `[data-testid="agent-apply-btn"]` validates strictly through `WasmMcpClient` (`__jiwaMcp`). Failures render a structured `[data-testid="agent-validation-error"]` alert with a Copy Error button, preserve the user's input text, and produce `0` mutations to the live score or undo stack.
- **AC-5 (US-2 — Raw & Fenced JSON Extraction for Commands and Scores):** Paste & Apply accepts raw JSON and single fenced JSON blocks for bare `Command[]`, wrapped `{ commands: [...] }`, and full `.jiwa.json` score objects, routing command arrays through MCP `dispatch_commands` (plus custom-pack `lint_score` when needed) and full scores through `validate_score` plus stateless `compile_playback`.
- **AC-6 (US-3 — Optional Browser-Local BYOK Security & Zero Idle Network):** The collapsible BYOK Compose section supports `openai-compatible`, `gemini` (`x-goog-api-key` header), and `anthropic` protocols with empty default endpoint, model, and API key fields, memory-only default storage, explicit storage opt-in, and a Clear Key action. Endpoint validation allows only `https:` or loopback `http:`; `0` network requests occur unless the user explicitly clicks Send; and `0` forbidden credential prefixes or hardcoded cloud URLs exist in `web/src/**`.
- **AC-7 (US-4 — Beat-Keyed Translucent Ghost-Note Diff Projection):** Validating a proposal enters Ghost-Note Diff preview without dirtying the live score, rendering translucent `.jiwa-ghost-diff` SVG markers inside `.jiwa-overlay` (`pointer-events: none`) for added, modified, and removed pitched events aligned to `(staffId, pageIndex, systemIndex)` geometry, plus `+N bars` stubs for appended measures and replay support across virtualized pages.
- **AC-8 (US-4 — Original vs. Proposed A/B Audio Audition):** Clicking `[data-testid="ghost-diff-audition-btn"]` unlocks audio synchronously and toggles cleanly between Original and statelessly compiled Proposed `PlaybackPlan`s (via `loadPlan` + clamped `play` from stopped/paused and `hotSwapPlan` during playback), keeping `OverlayProjector` and `PlayheadInterpolationStrategy` synchronized to the active track with `0` console or audio errors.
- **AC-9 (US-4 — Atomic Commit & Single-Step Undo Honesty):** Clicking `[data-testid="ghost-diff-accept-btn"]` stops any active audition before committing. Command-array proposals commit as one native `BatchCommand` so `1` Undo reverts the batch while preserving prior history and enabling Redo; full-score proposals commit via a `"ghost-accept"` origin preserving rehearsal state and providing a 1-step TS rollback snapshot on Undo with a clear hint when prior history existed.
- **AC-10 (US-5 — Provider-Agnostic Bar-Review & Sanitized Crop Popover):** Injecting review items via `BarReviewOverlayPort` or `window.__jiwaExtensions.barReview` renders pointer-enabled `[data-testid="bar-review-badge"]` indicators on valid measures in Arrange posture and opens a read-only comparison popover on click. All messages render via `textContent` (zero `innerHTML`); `cropImageUrl` allows only `data:image/*` and `blob:` rendered inside `<img referrerpolicy="no-referrer">`, rejecting `javascript:`, `http:`, `https:`, and `data:text/html` with `0` network requests.
- **AC-11 (US-6 — Rehearse Posture Strict `0`-Node Airgap & Audio Restoration):** Switching `Arrange -> Rehearse` (or booting a `#s=` rehearsal link) immediately hides `[data-testid="agent-bridge-btn"]`, closes the BYO-Agent modal, stops and restores Original playback if auditioning Proposed, removes all Ghost-Diff SVG and HTML audition bar nodes, and removes all `[data-testid="bar-review-badge"]` and popover nodes (`0` visible nodes).
- **AC-12 (Architecture — ISP 15-Interface & Domain Purity Ratchets):** `web/src/editor/domain/ports.ts` contains strictly `15` `export interface` blocks (`<= 4` methods each) with `AgentBridgePort` and `BarReviewOverlayPort` declared as `export type` aliases. Every file in `web/src/editor/domain/*.ts` stays `<= 500` split lines and passes `domainPurity.test.ts` and `valueObjects.test.ts` with `0` banned tokens and `0` WASM calls in `rAF` or hover.
- **AC-13 (Verification — Typecheck, Unit Tests & Offline E2E):** `npm --prefix web run typecheck`, `npm --prefix web run test` (including unit tests for `WasmMcpClient`, `agentBridgePolicy`, `ghostDiffPolicy`, `barReviewPolicy`, and `editorShell`), and `npx playwright test e2e/agent-byo-and-review.spec.ts` (running offline under `bootSatbEditorOffline` from the real Demo entry point) all pass with `0` errors.
- **AC-14 (Goal Oracle & Charter Proof Gate):** `./scripts/goal-agent-mcp-oracle.sh` passes `7/7` checks (`BIZWF_ORACLE_METRIC=100.0`, `threshold_ok=True`), `./scripts/goal-verify.sh` passes, and every modified file remains strictly inside Charter Allowed Paths with `0` edits to `pkg/core/**` or Forbidden/Protected Paths.

---

## 7. System Boundaries, NFRs & 12-Factor Constraints

### Option B Bounded Domains & 4-Wave Execution Plan

| Bounded Domain | Wave | Owned Paths | Key Deliverables |
| :--- | :---: | :--- | :--- |
| **`agent-contracts`** | 1 | `web/src/contracts/agent.ts`, `web/src/editor/domain/ports.ts` | Provider-agnostic DTOs and `export type` Open Extension Ports |
| **`wasm-mcp-client`** | 1 | `web/src/core-client/{mcpTypes,wasmMcpClient}.ts` | Stateless JSON-RPC 2.0 browser client over `__jiwaMcp` + unit tests |
| **`editor-agent-domain`** | 2 | `web/src/editor/domain/{navigation,agentBridge,ghostDiff,barReview}Policy.ts`, `editorSession.ts`, `overlayProjector.ts` | Pure policies, prompt builder, beat-keyed ghost diff, URL sanitizer |
| **`editor-agent-ui`** | 3 | `web/src/editor/adapters/*`, `web/src/styles/editor.css`, `web/src/main.ts` | Header Group 5 trigger, modal, BYOK adapter, overlays, A/B audio wiring |
| **`agent-e2e-verify`** | 4 | `web/e2e/agent-byo-and-review.spec.ts` | Offline Playwright verification of Checks 6 & 7 and Rehearse airgap |

### Quantified Non-Functional Requirements (NFRs)

| Category | Metric | Target | Hard Ceiling |
| :--- | :--- | :--- | :--- |
| **Oracle Gate** | Agent-MCP oracle pass rate | `7/7` (`100.0%`) | Zero regression on Checks 1–5 |
| **Header Budget** | `.jiwa-header` height & groups | `36px`, `6` groups | `<= 40px`, `<= 6` `.jiwa-header-control` |
| **Domain Budget** | Lines per domain file (`split`) | `<= 460` lines | `<= 500` lines; exact `15` `export interface` |
| **Offline Purity** | External requests in boot/edit/E2E | `0` requests | Strictly `0` unless BYOK Send clicked |
| **Frame Purity** | WASM calls in `rAF` / hover | `0` calls | Strictly `0` calls |
| **Payload Cap** | Single MCP JSON-RPC request | `<= 2 MiB` typical | `<= 32 MiB` (`MCP_MAX_MESSAGE_BYTES`) |

### Build-vs-Buy & 12-Factor App Constraints

- **Build vs. Buy:** Reuse the existing `pkg/mcp` WebAssembly router (`__jiwaMcp`), `BatchCommand`, `WebAudioPlayer.hotSwapPlan`, `BrowserFileAdapter.copyToClipboard`, and Verovio `RenderedScore` hit-boxes. Add zero new npm dependencies; implement thin browser-native `fetch` BYOK formatting and pure TypeScript domain policies directly.
- **Zero Backend & Runtime Configuration (12-Factor):** Jiwa remains 100% static and local-first. BYOK endpoints, models, and credentials come exclusively from user input at runtime, default to volatile memory, and never leak into source bundles, `.jiwa.json` exports, or rehearsal URL hashes.
- **Clean Separation of Concerns:** Pure domain modules hold zero DOM, audio, network, or WASM globals; `WasmMcpClient` stays isolated from mutable `__jiwaCore`; interactive controls live in HTML layers outside `.jiwa-overlay` SVG.

### Explicit Out-of-Scope & Charter Path Guardrails

- **Strictly Out of Scope:** Backend proxy servers, hosted AI keys, hardcoded commercial provider URLs, telemetry, custom Western staff engraving, and *notasi angka* lens UI.
- **Allowed Paths:** `pkg/mcp/**`, `cmd/**`, `web/src/**`, `web/e2e/**`, `web/public/llms.txt`, `web/public/ai.json`, `docs/epics/**`, `README.md` (note: Epic 3 targets strictly `web/src/**`, `web/e2e/**`, and `docs/epics/byo-agent-compose-ghost-diff-and-review-ports/**`).
- **Forbidden / Protected Paths (Zero Edits):** `pkg/core/**`, `go.mod`, `go.sum`, `scripts/goal-agent-mcp-oracle.sh`, `scripts/goal-verify.sh`, `testdata/corpus/**`, `docs/ontology.cue`, `.bizwf/goals/**`, `.github/workflows/**`, `Makefile`.
