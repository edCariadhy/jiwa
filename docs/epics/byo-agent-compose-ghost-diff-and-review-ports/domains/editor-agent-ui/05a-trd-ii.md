# 05a. TRD II — Domain & Essential Complexity Design (`editor-agent-ui`)

> **Epic:** `byo-agent-compose-ghost-diff-and-review-ports` (`jiwa` — Goal `agent-mcp-byo-and-review-ports`, Vertical Epic 3 of 4)  
> **Domain:** `editor-agent-ui` (Wave 3 — executes after Wave 1 `agent-contracts` & `wasm-mcp-client` and Wave 2 `editor-agent-domain` merge onto `main`)  
> **Upstream Gates Verified:** `01-destination-document.md`, `02b-epic-prd.md`, `04a-trd-i-c4.md` (`approved_by: goal-charter:agent-mcp-byo-and-review-ports`; `04b-arch-amendment.md` not required), `03c-test-fixtures.md` (`approved_by: qa-agent`)  
> **Classification:** `state_diagram_needed: true` *(paired [05a-editor-agent-ui-state.excalidraw](../../diagrams/05a-editor-agent-ui-state.excalidraw) + `.svg` encoding `SD-1..SD-3`)*  
> **Ontology Law:** `docs/ontology.cue` (frozen, read-only — `web_editor` imports `web_contracts` only; `web/src/main.ts` is the sole composition root)  
> **Craft Standard:** `coding-ontology/v1` (`System` tier — pure decision/presentation models, `ISP <= 4`, file `<= 350` LOC for new modules, fn `<= 50` LOC, nesting `<= 3`, params `<= 4`)  
> **Owner:** `tech-lead-domain` (`editor-agent-ui`)  
> **Downstream Consumers:** `swe-agent` (`editor-agent-ui`), `agent-e2e-verify` (Wave 4), `seit-agent`  
> **Linked Acceptance Criteria & Fixtures:** `AC-1`–`AC-13` (`FIX-AC1-01..03`, `FIX-AC2-01..03`, `FIX-AC3-02..03`, `FIX-AC4-01..02`, `FIX-AC5-02`, `FIX-AC6-01..04`, `FIX-AC7-02..04`, `FIX-AC8-01..03`, `FIX-AC9-01..03`, `FIX-AC10-01..04`, `FIX-AC11-01..03`, `FIX-AC12-01..03`, `FIX-AC13-01`)

---

## In Three Sentences

Waves 1 and 2 establish the provider-agnostic agent contracts, stateless browser MCP client, and pure editor domain policies, yet arrangers still lack the browser UI, translucent ghost-diff overlays, before-and-after audio audition, opt-in BYOK sender, and read-only bar-review surface needed to collaborate safely. Wave 3 delivers all Arrange-only views, browser adapters, SVG/HTML overlay layers, centralized A/B audio teardown, and composition-root wiring in `web/src/main.ts` while enforcing strict `0`-node Rehearse airgap and zero-secret defaults. Every musical mutation stays delegated through Wave 2 `EditorSession` and `WasmMcpClient` with zero edits to `domain/**`, `contracts/**`, `core-client/**`, or `pkg/core/**`.

## At-a-Glance Snapshot

| Dimension | Architectural Decision |
| :--- | :--- |
| **Exclusive Write Scope** | `web/src/editor/adapters/{agentBridgeModalView,byokComposeAdapter,browserAgentBridgeAdapter,ghostDiffBarView,barReviewOverlayView,browserBarReviewStore,chromeHeaderView,commandPaletteView,svgOverlayRenderer,sheetViewport,editorShell}.ts`, `web/src/styles/editor.css`, `web/src/main.ts`, `web/src/editor/__tests__/{fakes,editorShell.test}.ts`, `web/src/editor/adapters/__tests__/{agentBridgeUi,chromeViews}.test.ts` |
| **Must Never Touch** | `web/src/editor/domain/**`, `web/src/contracts/**`, `web/src/core-client/**`, `web/e2e/**`, `pkg/**`, `cmd/**`, `docs/ontology.cue`, `scripts/goal-*.sh`, `testdata/corpus/**`, `.bizwf/goals/**`, `.github/workflows/**`, `Makefile`, `go.mod`, `go.sum` |
| **Ontology Firewall** | `BrowserAgentBridgeAdapter` depends only on structural `McpScoreBridgePort` from `../../contracts`; `web/src/main.ts` alone imports `WasmMcpClient` from `./core-client` |
| **Header & Focus Lock** | `[data-testid="agent-bridge-btn"]` in Group 5 (`<= 40px`, strictly `6` groups); `"AgentModal"` blocks `100%` of canvas/transport shortcuts and restores `.jiwa-sheet` on `Escape` |
| **Overlay & Audio Safety** | `.jiwa-overlay` SVG stays `pointer-events: none` (replayed on virtualized page hydration); HTML bar (`z-index: 36`) & badges (`z-index: 15/37`); `GhostAuditionCoordinator` centralizes A/B toggle & teardown |
| **BYOK & Review Security** | Empty BYOK defaults, memory-only default, `https:` or loopback `http:`, `x-goog-api-key` header, `credentials: "omit"`, `no-referrer`, `textContent`-only review popover, `0` idle network, `0` secret tokens |

---

## 1. First-Principles Domain Invariants

Before naming DOM elements, CSS rules, or `fetch` options, Wave 3 is governed by three pure runtime transition laws over immutable `EditorSnapshot` state, user gestures, and external read-only review injections:

```text
AuditionTransition: (AuditionState_t x AuditionCmd)          -> (AuditionState_{t+1}, PlaybackEffects) | AuditionFailure
ModalIoTransition:  (ModalIoState_t x ModalUserAction)       -> (ModalIoState_{t+1}, ClipboardOrByokEffect) | ValidationAlert
ReviewAirgapLaw:    (Posture x Reviews x ActiveMeasureId)    -> ArrangeOverlayProjection | EmptyZeroNodeAirgap
```

### 1.1 Irreducible Domain Invariants (`UI-1` – `UI-10`)

1. **`UI-1` — Ontology Import Firewall & Zero Direct AST Mutation (`docs/ontology.cue`, `AGENTS.md` §1.2):**
   - No file under `web/src/editor/**` may import from `web/src/core-client/**`, `web/src/engraver/**`, or `web/src/playback/**`.
   - `BrowserAgentBridgeAdapter` depends strictly on structural `McpScoreBridgePort` exported by `web/src/contracts`. `web/src/main.ts` is the sole composition root instantiating `WasmMcpClient`, `ByokComposeAdapter`, `BrowserAgentBridgeAdapter`, and `BrowserBarReviewStore`.
   - No adapter ever mutates `ScoreDTO` directly; every commit dispatches through `EditorSession` effects (`BatchCommand` or validated `loadJson`).
2. **`UI-2` — Chrome Detox Group 5 Budget & `Cmd+K` Parity (`AC-1`, `FIX-AC1-01..03`):**
   - `[data-testid="agent-bridge-btn"]` mounts inside existing Group 5 (`[data-control-group="palette"]`) alongside `Cmd+K` and `Timbre`.
   - `.jiwa-header` height remains `<= 40px` (`36px` target), `.jiwa-header-control` count stays strictly `6`, and `[data-control-group="transport"] button` stays strictly `1`.
   - `[data-testid="agent-bridge-btn"]` is hidden whenever `snap.posture === "rehearse" || snap.score === null || snap.rehearsal.readOnlyHashLock`. `CommandPaletteView` lists `"Open BYO-Agent Bridge"` exclusively in Arrange posture with a loaded unlocked score.
3. **`UI-3` — `"AgentModal"` Focus Isolation (`AC-2`, `FIX-AC2-01..03`):**
   - While `snap.focusScope === "AgentModal"`, `EditorShell.handleKeyDown` delegates directly to `KeyIntentPolicy.resolve`, which returns `null` for every key except `Escape` (`{ type: "CancelFocusScope" }`).
   - Pressing `a`–`g`, `Space`, `\`, `ArrowDown`, or `Cmd/Ctrl+Z` across `<input>`, `<textarea>`, `<input type="checkbox">`, `<select>`, and `<button>` inside the modal fires `0` canvas edits, transport toggles, or posture switches while preserving native control behavior. Pressing `Escape` closes the modal, aborts any in-flight BYOK request, and returns `document.activeElement` to `.jiwa-sheet`.
4. **`UI-4` — Synchronous Prompt Preview & Resilient Clipboard Fallback (`AC-3`, `FIX-AC3-02..03`):**
   - On `CopyAgentPrompt`, `AgentBridgeModalView` populates its readonly prompt preview `<textarea>` synchronously before awaiting `files.copyToClipboard(packet.text)`.
   - On clipboard success, displays polite confirmation; on clipboard rejection or missing `navigator.clipboard`, auto-expands the readonly preview with fallback copy guidance and zero uncaught exceptions.
5. **`UI-5` — Fail-Closed Stateless Validation & Non-Destructive Draft Preservation (`AC-4`, `FIX-AC4-01..02`, `FIX-AC5-02`):**
   - `BrowserAgentBridgeAdapter.validateReply` routes exclusively through `McpScoreBridgePort` (`__jiwaMcp`) without touching `__jiwaCore`. When a custom rule pack is active on a `commands` proposal, it invokes `dispatchCommands(score, commands, "none")` followed statelessly by `lintScore(proposedScore, { customJson })`.
   - On any parse, protocol, domain, or bridge error, `[data-testid="agent-validation-error"]` renders with `role="alert"` and a one-click Copy Error button, while `[data-testid="agent-reply-input"]` preserves the user's exact draft text untouched and `__jiwaCore` records `0` mutations.
6. **`UI-6` — Zero-Secret Opt-In Browser-Local BYOK Security (`AC-6`, `FIX-AC6-01..04`):**
   - Collapsible BYOK drawer supports strictly `openai-compatible`, `gemini`, and `anthropic` protocols with empty default endpoint URL, model, and API key inputs.
   - Default key storage mode is volatile JS memory (`"memory"`), with explicit opt-in to `"session"` or `"local"` and one-click Clear Key wiping memory and opted-in Web Storage.
   - `ByokComposeAdapter` validates endpoints via Wave 2 `AgentBridgePolicy.validateByokEndpointUrl` (`https:` or loopback `http://localhost` / `http://127.0.0.1` / `http://[::1]` only), sends Gemini keys strictly via `x-goog-api-key` header (never query string), enforces `credentials: "omit"` and `referrerPolicy: "no-referrer"`, never logs/exports/echoes credentials, converts CORS/offline `TypeError` failures into actionable guidance back to Copy Prompt + Paste & Apply, and issues strictly `0` network requests unless the user explicitly clicks Send.
   - Zero forbidden credential prefixes or hardcoded commercial cloud URLs appear anywhere in non-test `web/src/**` (including comments and placeholders).
7. **`UI-7` — Pointer Layer Split & Virtualized Page Overlay Replay (`AC-7`, `FIX-AC7-02..04`):**
   - `.jiwa-overlay` SVG remains strictly `pointer-events: none`, rendering Wave 2's `model.ghostDiff` under `<g class="jiwa-ghost-diff">` (translucent added/modified/removed noteheads, ledger lines, removed-measure strike-through rects, dashed `+N bars` stub).
   - Interactive controls live strictly in pointer-enabled HTML layers: `GhostDiffBarView` (`z-index: 36`) and `BarReviewOverlayView` badges (`.jiwa-bar-review-layer`, `z-index: 15`) + popover (`z-index: 37`), stopping pointer propagation so badge clicks never trigger canvas selection.
   - `SheetViewport` caches `lastOverlayModels` and replays both the page's SVG overlay and its Bar-Review badge layer inside `hydratePage(...)` so multi-page virtualized scores render ghost markers and badges immediately upon scroll with `0` WASM re-validation.
8. **`UI-8` — Synchronized A/B Audio Audition & Centralized Teardown (`AC-8`, `AC-9`, `FIX-AC8-01..03`, `FIX-AC9-01..03`):**
   - `GhostAuditionCoordinator` explicitly tracks `proposedPlan`, `loadedPlanSource` (`"original" | "proposed" | null`), and `activeAuditionTrack` (`"original" | "proposed"`).
   - `resolveActivePlan(snap)` returns `proposedPlan` iff `snap.posture === "arrange" && snap.ghostDiff?.auditionTrack === "proposed" && proposedPlan !== null`, else `cachedPlan`, and feeds BOTH `OverlayProjector.project` and `PlayheadInterpolationStrategy.project`.
   - Clicking `[data-testid="ghost-diff-audition-btn"]` calls `pbCtrl.unlock()` synchronously, compiles `proposedPlan` statelessly via `agentBridge.compileProposedPlayback` (handling failure gracefully without corrupting state), uses `loadPlan` + clamped `play(fromSec)` from stopped/paused, and uses `hotSwapPlan` when toggling live during playback.
   - Centralized `teardownGhostDiffAudio` executes BEFORE `CommitGhostCommands` (`BatchCommand`) or `CommitGhostFullScore` (`loadJson`, `origin: "ghost-accept"`), and on Cancel, Rehearse switch, `#s=` boot, score load, manual Undo/Redo, and `dispose()` — stopping Proposed playback, clearing `proposedPlan`, resetting `loadedPlanSource = null`, and resetting `activeAuditionTrack = "original"`.
9. **`UI-9` — Sanitized Read-Only Bar-Review & Crop Popover (`AC-10`, `FIX-AC10-01..04`):**
   - `BrowserBarReviewStore` implements `BarReviewOverlayPort` (`4` methods), sanitizing every write via Wave 2 `BarReviewPolicy` and exposing a frozen read-only extension hook at `window.__jiwaExtensions.barReview` (`Object.freeze({ setReviews, clear, getReviews })`).
   - `BarReviewOverlayView` renders all messages and `sourceLabel` strings strictly via `textContent` (zero `innerHTML`), ignores unknown `measureId`s, and mounts `<img referrerpolicy="no-referrer">` strictly for sanitized `data:image/*` or `blob:` URIs (`0` external network requests).
10. **`UI-10` — Universal Rehearse Posture Strict `0`-Node Airgap (`AC-11`, `FIX-AC11-01..03`):**
    - Switching `Arrange -> Rehearse` or booting a `#s=` read-only link immediately hides `[data-testid="agent-bridge-btn"]`, aborts any in-flight BYOK `fetch`, closes `AgentBridgeModalView` (`focusScope: "Canvas"`), runs `teardownGhostDiffAudio()`, clears `.jiwa-ghost-diff` SVG nodes (`staticGroup.replaceChildren()`), clears `GhostDiffBarView` (`replaceChildren()`), and clears all `[data-testid="bar-review-badge"]` and crop popover nodes (`replaceChildren()`), guaranteeing strictly `0` visible agent, ghost-diff, or bar-review nodes.

### 1.2 Layer-3 Adapter & Audio State Machine (`SD-1` – `SD-3`)

![Layer-3 Adapter & Audio State Machine](../../diagrams/05a-editor-agent-ui-state.excalidraw.svg)

*Canonical editable Excalidraw source: [05a-editor-agent-ui-state.excalidraw](../../diagrams/05a-editor-agent-ui-state.excalidraw)*

| Machine | State | Trigger / Guard | Next State & Invariant |
| :--- | :--- | :--- | :--- |
| **SD-1 (`GhostAuditionCoordinator`)** | `OriginalIdle` | Click `ghost-diff-audition-btn` (`ghostDiff != null`) | `unlock()` synchronously -> `CompilingProposed` |
| **SD-1** | `CompilingProposed` | `compileProposedPlayback` returns `{ ok: false }` | `OriginalIdle` + polite non-fatal alert (`0` playhead corruption) |
| **SD-1** | `CompilingProposed` | `{ ok: true, plan }` | `AuditionProposed` (`loadPlan(plan)` + `play(clampedSec)` or `hotSwapPlan`) |
| **SD-1** | `AuditionProposed` | Click `ghost-diff-audition-btn` while playing | `AuditionOriginal` (`hotSwapPlan(originalPlan)`, `loadedPlanSource = "original"`) |
| **SD-1** | `AuditionOriginal` | Click `ghost-diff-audition-btn` while playing | `AuditionProposed` (`hotSwapPlan(proposedPlan)`, `loadedPlanSource = "proposed"`) |
| **SD-1** | Any `Audition*` | Accept, Cancel, Rehearse, Load, Undo/Redo, `dispose()` | `TeardownAndCommit` -> `stop()` if Proposed, null `proposedPlan`, reset `"original"` before commit |
| **SD-2 (`AgentBridgeModalView`)** | `ModalClosed` | Group 5 button or `Cmd+K` (Arrange + unlocked score) | `ModalOpen` (`focusScope: "AgentModal"`, `0` canvas shortcut leaks) |
| **SD-2** | `ModalOpen` | Click `agent-copy-prompt-btn` | `PromptCopied / Fallback` (sync preview; auto-expand on clipboard rejection) |
| **SD-2** | `ModalOpen` | Explicit BYOK Send (`https:` or loopback `http:`) | `ByokInFlight` (`AbortController`, `credentials: "omit"`, `no-referrer`) |
| **SD-2** | `ByokInFlight` / `ModalOpen` | CORS/offline failure OR invalid MCP reply | `AlertPreservingDraft` (`role="alert"`, Copy Error btn, draft intact, `0` live edits) |
| **SD-2** | `ModalOpen` / `ByokInFlight` | `Escape` / Close / Rehearse | Abort `fetch`, `ModalClosed`, restore `.jiwa-sheet` focus |
| **SD-3 (`BarReviewOverlayView`)** | `ReviewsEmpty` | `barReview.setReviews(items)` (Arrange) | `BadgesMountedArrange` (`[data-testid="bar-review-badge"]` on valid `MeasureHitBox`es) |
| **SD-3** | `BadgesMountedArrange` | Click badge | `CropPopoverOpen` (`textContent` + `<img referrerpolicy="no-referrer">`) |
| **SD-3** | Any `SD-1`/`SD-2`/`SD-3` | `SetPosture("rehearse")` or `#s=` boot or `dispose()` | `AirgappedRehearse` (`replaceChildren()` -> `0` visible nodes, Original audio restored) |

---

## 2. Essential Complexity (Pure Domain Core)

Wave 3 never edits `web/src/editor/domain/**` or `web/src/contracts/**`. It consumes Wave 1 and Wave 2 contracts read-only and isolates Wave 3's own UI presentation, wire-codec, key-vault, and audio-coordination decisions into pure, zero-DOM-side-effect behavioral classes co-located in `web/src/editor/adapters/`:

```text
Read-Only Upstream Pure Core (Waves 1–2):
  web/src/contracts/agent.ts                # AgentProposal, AgentPromptPacket, GhostDiffModel, BarReviewItem,
                                            # ByokProviderConfig, ByokComposeResult, McpScoreBridgePort
  web/src/editor/domain/ports.ts            # 15 frozen interfaces + export type AgentBridgePort, BarReviewOverlayPort
  web/src/editor/domain/agentBridgePolicy.ts# buildPromptPacket, extractAndParseReply, validateByokEndpointUrl, formatCopyableError
  web/src/editor/domain/ghostDiffPolicy.ts  # computeDiff, projectToPage (multi-system StaffHitBox + +N bars stub)
  web/src/editor/domain/barReviewPolicy.ts  # sanitizeCropImageUrl, sanitizeReviews
  web/src/editor/domain/editorSession.ts    # Aggregate Root ("AgentModal", "ghost-accept", 1-step full-score rollback, Rehearse airgap)
  web/src/editor/domain/overlayProjector.ts # PageOverlayModel.ghostDiff

Wave 3 Adapter-Scoped Pure Behavioral Models (web/src/editor/adapters/):
  agentBridgeModalView.ts  # AgentModalViewModel (snapshot -> modal visibility/alert/draft state) + ByokKeyVault
  byokComposeAdapter.ts    # ByokWireCodec (protocol request builder, response extractor, zero-secret error mapper)
  ghostDiffBarView.ts      # GhostDiffBarViewModel (summary chips, undo-history notice, A/B track labels)
  barReviewOverlayView.ts  # BarReviewPageProjection (MeasureHitBox -> page percentage badge coordinates)
  editorShell.ts           # GhostAuditionCoordinator (A/B audio state transitions, clamped seek, centralized teardown)
```

### 2.1 `AgentModalViewModel` & `ByokKeyVault`

- **`AgentModalViewModel.fromSnapshot(snap)`** (Immutable Value Object):
  - `isOpen()`: `snap.posture === "arrange" && !snap.rehearsal.readOnlyHashLock && snap.score !== null && snap.agentModalOpen`.
  - `hasValidationError()`: `snap.agentValidationError !== null`.
  - `canSubmitReply(draft)`: `!snap.agentBusy && draft.trim().length > 0`.
  - `copyableErrorText()`: delegates to `snap.agentValidationError?.copyableText ?? ""`.
- **`ByokKeyVault`** (Encapsulated Secret Lifecycle Object):
  - Holds `apiKey`, `storageMode` (`"memory"` default, `"session"`, `"local"`), `protocol`, `endpointUrl`, and `model` strictly in memory unless the user explicitly opts into Web Storage (`sessionStorage` / `localStorage` under a single key `jiwa.byok.config.v1`, never populated on default boot).
  - Methods: `readConfig(): ByokProviderConfig`, `updateConfig(patch)`, `clearKey()` (wipes in-memory `apiKey` AND removes persisted key from both `sessionStorage` and `localStorage` safely inside `try/catch`), `toSanitizedSummary()` (returns protocol/storageMode without ever including `apiKey`).

### 2.2 `ByokWireCodec` (Pure Wire Framing Strategy)

- **`buildRequest(promptText, config)`:**
  - Parses and validates `config.endpointUrl` via Wave 2 `AgentBridgePolicy.validateByokEndpointUrl` (fail-closed: rejects empty, non-`https:`, non-loopback `http:`, `file:`, `javascript:`, `data:`).
  - Validates non-empty `config.model` and non-empty `config.apiKey` (except loopback endpoints where local models like Ollama may allow empty key).
  - Builds `{ url, headers, body }` cleanly per `config.protocol`:
    - `"openai-compatible"`: `Authorization: Bearer <key>` (when key non-empty), `Content-Type: application/json`, body `{ model, messages: [{ role: "user", content: promptText }], temperature: 0 }`.
    - `"gemini"`: `x-goog-api-key: <key>` header (NEVER `?key=` query param!), `Content-Type: application/json`, body `{ contents: [{ role: "user", parts: [{ text: promptText }] }] }`.
    - `"anthropic"`: `x-api-key: <key>`, `anthropic-version: "2023-06-01"`, `anthropic-dangerous-direct-browser-access: "true"`, `Content-Type: application/json`, body `{ model, max_tokens: 4096, messages: [{ role: "user", content: promptText }] }`.
  - Always attaches `credentials: "omit"` and `referrerPolicy: "no-referrer"`.
- **`extractReplyText(protocol, payload)`:**
  - Extracts assistant text deterministically from `choices[0].message.content` (`openai-compatible`), `candidates[0].content.parts[0].text` (`gemini`), or `content[0].text` (`anthropic`), returning a structured `AgentValidationError` (`stage: "bridge"`) on unexpected JSON shapes.
- **`mapFetchError(err, apiKey)`:**
  - Scrubs any accidental occurrence of `apiKey` (if length `>= 4`) from error text, distinguishes `AbortError` vs. CORS/offline `TypeError`, and produces an actionable `AgentValidationError` guiding the user back to Copy Prompt + Paste & Apply.

### 2.3 `GhostDiffBarViewModel` & `BarReviewPageProjection`

- **`GhostDiffBarViewModel.fromSnapshot(snap)`** (Immutable Value Object):
  - `isVisible()`: `snap.posture === "arrange" && snap.ghostDiff !== null`.
  - `summaryChips()`: builds concise deterministic pills (`+N added`, `~N modified`, `-N removed`, `+N bars`, `-N bars`, `+Part`, `Tempo X -> Y BPM`, `Header updated`).
  - `undoNotice()`: non-blocking hint string iff `snap.ghostDiff.replacesUndoHistoryHint === true` (`"Full-score replacement resets earlier undo history; 1-step Undo reverts this proposal."`).
  - `auditionButtonLabel()` & `auditionPressed()`: `"Audition: Proposed"` / `"true"` vs. `"Audition: Original"` / `"false"`.
- **`BarReviewPageProjection.projectPage(page, rendered, reviews, activeMeasureId)`** (Pure Geometry Value Object):
  - Filters `reviews` strictly against `rendered.measures` (ignoring unknown `measureId`s — `FIX-AC10-04`) for measures whose `pageIndex === page.pageIndex`.
  - Computes highest severity (`error > warning > info`), count, and CSS percentage coordinates `(leftPct, topPct)` from `MeasureHitBox.bbox` against `page.viewBox` so badges stay aligned across responsive scaling.

### 2.4 `GhostAuditionCoordinator` (Behavioral Audio State Controller)

Encapsulates the entire `SD-1` audio state machine cleanly out of `EditorShell`'s general effect loop:

- **State:** `proposedPlan: PlaybackPlan | null`, `loadedPlanSource: "original" | "proposed" | null`, `activeAuditionTrack: "original" | "proposed"`.
- **`resolveActivePlan(snap, originalPlan)`:** returns `this.proposedPlan` iff `snap.posture === "arrange" && snap.ghostDiff?.auditionTrack === "proposed" && this.proposedPlan !== null`, else `originalPlan`.
- **`clampSeekSec(currentSec, plan)`:** clamps `currentSec` to `[0, Math.max(0, plan.totalDurationSec - 0.05)]` (safe when Original and Proposed differ in duration or tempo).
- **`toggleTrack(ctx)`:** orchestrates synchronous `pbCtrl.unlock()`, lazy `compileProposedPlayback` (with non-fatal error return on `!res.ok`), `hotSwapPlan` when `transport === "Playing"`, or `loadPlan` + `play(clampedSec)` when `transport !== "Playing"`.
- **`teardown(pbCtrl)`:** idempotent centralized reset stopping playback if `loadedPlanSource === "proposed"` or `activeAuditionTrack === "proposed"`, clearing `proposedPlan`, setting `loadedPlanSource = null`, and setting `activeAuditionTrack = "original"`.

---

## 3. Accidental Complexity (Adapters / Infrastructure)

### 3.1 `ChromeHeaderView` & `CommandPaletteView` (`chromeHeaderView.ts`, `commandPaletteView.ts`)

- **`ChromeHeaderView`:**
  - Inside Group 5 (`paletteGroup`, `[data-control-group="palette"]`), create `this.agentBtn` (`textContent = "Agent"`, `title = "BYO-Agent Compose Bridge"`, `dataset.testid = "agent-bridge-btn"`, `aria-controls = "jiwa-agent-modal"`, `aria-expanded = "false"`, `hidden = true`) and append beside `this.paletteBtn` and `this.timbreBtn`.
  - Clicking dispatches `{ type: "OpenAgentModal" }` (or `{ type: "OpenFocusScope", scope: "AgentModal" }` matching Wave 2's exact merged action union).
  - In `render(snap)`: `const canShow = snap.posture === "arrange" && snap.score !== null && !snap.rehearsal.readOnlyHashLock`; `this.agentBtn.hidden = !canShow`; sync `aria-expanded`, `aria-pressed`, and `is-active` to `snap.agentModalOpen`.
  - Guarantees `.jiwa-header-control` count stays strictly `6`, `[data-control-group="transport"] button` stays `1`, and `.jiwa-header` height stays `<= 40px` (`36px` target).
- **`CommandPaletteView`:**
  - Add `readonly arrangeOnly?: boolean` metadata to `PaletteItem` and add `{ label: "Open BYO-Agent Bridge", shortcut: "", arrangeOnly: true, action: ... }`.
  - Capture `this.arrangeAvailable = snap.posture === "arrange" && snap.score !== null && !snap.rehearsal.readOnlyHashLock` in `render(snap)` and filter out `arrangeOnly` items in `renderList(...)` whenever `!this.arrangeAvailable` (`FIX-AC1-03`).

### 3.2 `AgentBridgeModalView` (`web/src/editor/adapters/agentBridgeModalView.ts`)

- **Root:** `<div id="jiwa-agent-modal" class="jiwa-modal-backdrop jiwa-agent-modal-backdrop" data-testid="agent-modal" role="dialog" aria-modal="true" aria-label="BYO-Agent Compose Bridge" hidden>`.
- **Persistent DOM Tree (zero focus drop across ticks/renders):**
  - Header: title `"BYO-Agent Compose Bridge"` + close button (`data-testid="agent-modal-close-btn"`).
  - Section 1 (Prompt Packet): instruction input (`data-testid="agent-instruction-input"`), `[data-testid="agent-copy-prompt-btn"]`, polite status readout (`data-testid="agent-copy-status"`, `role="status"`, `aria-live="polite"`), and collapsible readonly `<textarea readonly data-testid="agent-prompt-preview">` (populated synchronously before clipboard write; auto-expanded on clipboard failure).
  - Section 2 (Paste & Apply): `<textarea data-testid="agent-reply-input">` (preserved intact across errors — never wiped on re-render unless modal explicitly resets after successful preview/accept), `[data-testid="agent-apply-btn"]`, and structured alert block `<div data-testid="agent-validation-error" role="alert" hidden>` with error text (`textContent`) + Copy Error button (`data-testid="agent-copy-error-btn"`).
  - Section 3 (Collapsible BYOK Drawer — `<details data-testid="agent-byok-drawer">`): protocol `<select data-testid="agent-byok-protocol">` (`openai-compatible`, `gemini`, `anthropic`), endpoint `<input type="url" data-testid="agent-byok-endpoint">` (default `""`, placeholder `"https://your-endpoint.example/v1/..."` — zero hardcoded cloud domains!), model `<input type="text" data-testid="agent-byok-model">` (default `""`), API key `<input type="password" autocomplete="off" data-testid="agent-byok-key">` (default `""`, placeholder `"Enter API key"` — zero forbidden secret prefixes!), storage mode checkbox/select (`data-testid="agent-byok-persist-toggle"` + `data-testid="agent-byok-storage-mode"` defaulting to `"memory"`), Clear Key button (`data-testid="agent-byok-clear-key-btn"`), and explicit Send button (`data-testid="agent-byok-send-btn"`).
- **Focus & Backdrop Hygiene:** Clicking backdrop dispatches `CancelFocusScope`; `focus()` focuses the instruction input; `render(snap)` hides immediately when `!vm.isOpen()` and clears alert/busy state cleanly.

### 3.3 `ByokComposeAdapter` & `BrowserAgentBridgeAdapter`

- **`ByokComposeAdapter` (`web/src/editor/adapters/byokComposeAdapter.ts`):**
  - Accepts injectable `fetchImpl: typeof fetch` (defaults to `globalThis.fetch`) for 100% offline deterministic unit tests.
  - Uses `ByokWireCodec.buildRequest`, executes `fetchImpl(req.url, { method: "POST", headers: req.headers, body: req.body, credentials: "omit", referrerPolicy: "no-referrer", signal })`, checks `!res.ok` (sanitizing error text), parses JSON, and decodes via `ByokWireCodec.extractReplyText`.
  - Never triggers any request on construction or idle state.
- **`BrowserAgentBridgeAdapter` (`web/src/editor/adapters/browserAgentBridgeAdapter.ts`):**
  - Implements `AgentBridgePort` (`3` methods: `validateReply`, `compileProposedPlayback`, `composeWithByok`).
  - Constructor accepts `(mcp: McpScoreBridgePort, byok?: ByokComposeAdapter)` — importing `McpScoreBridgePort` strictly from `../../contracts` (**zero** imports from `../../core-client`!).
  - **`validateReply(req)`:**
    - If `req.proposal.kind === "commands"`:
      - If `!req.activeRulePack.builtIn && req.customRulePackJson`: calls `mcp.dispatchCommands(req.currentScore, req.proposal.commands, "none")` -> if ok, calls `mcp.lintScore(proposedScore, { customJson: req.customRulePackJson })` (`FIX-AC5-02`).
      - Else: calls `mcp.dispatchCommands(req.currentScore, req.proposal.commands, req.activeRulePack.id)`.
    - If `req.proposal.kind === "full-score"`:
      - Calls `mcp.validateScore(req.proposal.score)` -> if ok, calls `mcp.lintScore(validatedScore, opts)` using active built-in or custom pack.
    - Maps `WasmMcpClient` protocol errors (`stage: "protocol"`) and tool errors (`stage: "domain"`) into `AgentValidationError` with `copyableText`.
  - **`compileProposedPlayback(proposedScore, options)`:**
    - Calls `mcp.compilePlayback(proposedScore, { humanize: options?.humanize })` and maps failure cleanly into `{ ok: false, error }`.
  - **`composeWithByok(req)`:** delegates to `this.byok.compose(req)`.

### 3.4 `GhostDiffBarView`, `BarReviewOverlayView` & `BrowserBarReviewStore`

- **`GhostDiffBarView` (`web/src/editor/adapters/ghostDiffBarView.ts`):**
  - Root: `<aside class="jiwa-ghost-diff-bar" data-testid="ghost-diff-bar" role="region" aria-label="Ghost Note Diff Preview" hidden>`.
  - When `!vm.isVisible()`: sets `root.hidden = true` and calls `root.replaceChildren()` so Rehearse posture leaves `0` child nodes.
  - When visible: mounts summary chips (`textContent`), optional non-blocking undo hint (`data-testid="ghost-diff-undo-hint"`), `[data-testid="ghost-diff-audition-btn"]` (`aria-pressed`), `[data-testid="ghost-diff-accept-btn"]`, and Cancel button (`data-testid="ghost-diff-cancel-btn"`).
- **`BarReviewOverlayView` (`web/src/editor/adapters/barReviewOverlayView.ts`):**
  - Manages per-page `.jiwa-bar-review-layer` HTML containers mounted inside `.jiwa-page` (and replayed on virtualized hydration) plus a single read-only popover `<aside class="jiwa-bar-review-popover" data-testid="bar-review-popover" role="dialog" aria-label="Bar Review" hidden>`.
  - Each badge is a `<button type="button" class="jiwa-bar-review-badge jiwa-bar-review-badge--{severity}" data-testid="bar-review-badge" data-measure-id="{measureId}">` whose click stops propagation and dispatches bar-review selection.
  - Popover renders every `sourceLabel`, `severity`, and `message` exclusively via `textContent` (zero `innerHTML` — `FIX-AC10-03`). Only when `item.cropImageUrl` passes Wave 2 `BarReviewPolicy.sanitizeCropImageUrl` does it append `<img class="jiwa-bar-review-crop" referrerpolicy="no-referrer" alt="Source scan crop">` with `.src = safeUrl` (`FIX-AC10-02`).
  - When `snap.posture !== "arrange"` or `snap.score === null`: calls `replaceChildren()` on every page's `.jiwa-bar-review-layer` and hides + `replaceChildren()` on the popover (`0` visible `[data-testid="bar-review-badge"]` and `0` popover nodes — `FIX-AC11-01..03`).
- **`BrowserBarReviewStore` (`web/src/editor/adapters/browserBarReviewStore.ts`):**
  - Implements `BarReviewOverlayPort` (`getReviews`, `setReviews`, `clear`, `subscribe`), delegating sanitization to Wave 2 `BarReviewPolicy.sanitizeReviews` (retaining raw sanitized items until a score is mounted and re-filtering against active `ScoreDTO` on projection).
  - Provides `createFrozenExtensionSurface()` returning `Object.freeze({ setReviews, clear, getReviews })` for `window.__jiwaExtensions.barReview`.

### 3.5 `SvgOverlayRenderer` & `SheetViewport`

- **`SvgOverlayRenderer` (`web/src/editor/adapters/svgOverlayRenderer.ts`):**
  - Inside `renderOverlays(models)`, when `model.ghostDiff` has any noteheads, removed-measure rects, or appended-bars stub, appends `<g class="jiwa-ghost-diff">` inside `layer.staticGroup` (which already sits inside `<svg class="jiwa-overlay">` with `pointer-events: none` and runs `g.replaceChildren()` on every render):
    - Translucent ellipses (`rx=5.5`, `ry=4`, `fill-opacity="0.45"`, `stroke-width="1.5"`) classed `jiwa-ghost-note--added`, `jiwa-ghost-note--modified`, `jiwa-ghost-note--removed`, plus ledger `<line>` segments.
    - Removed-measure shaded `<rect class="jiwa-ghost-removed-measure">` + diagonal strike-through `<line>`.
    - Appended-measure dashed `<rect class="jiwa-ghost-appended-stub" stroke-dasharray="5 4">` + `<text>+N bars</text>`.
- **`SheetViewport` (`web/src/editor/adapters/sheetViewport.ts`):**
  - Add `private lastOverlayModels: readonly PageOverlayModel[] = []` and `private lastBarReviewState: { snap: EditorSnapshot; rendered: RenderedScore } | null = null`.
  - In `renderOverlays(models)`: cache `this.lastOverlayModels = models` and forward to `this.overlayRenderer.renderOverlays(models)`.
  - Add `renderBarReviews(snap: EditorSnapshot): void` delegating to `BarReviewOverlayView` per hydrated page (and caching for virtualized replay).
  - In `hydratePage(pageEl, page)`: after attaching SVG overlay, create `.jiwa-bar-review-layer`, replay the matching `lastOverlayModels` entry for `page.pageIndex` if present (`FIX-AC7-04`), and replay `BarReviewOverlayView` badges for `page.pageIndex` if present.
  - In `handlePointerDown`: return early if `ev.target instanceof Element && ev.target.closest(".jiwa-bar-review-layer, .jiwa-bar-review-popover")` so clicking a badge never moves the score cursor or starts a drag selection.

### 3.6 `EditorShell`, Styles & Composition Root (`editorShell.ts`, `editor.css`, `main.ts`)

- **`EditorShell` (`web/src/editor/adapters/editorShell.ts`):**
  - Add optional `readonly agentBridge?: AgentBridgePort` and `readonly barReview?: BarReviewOverlayPort` to `EditorShellDeps` (zero breaking changes for existing `editorShell.test.ts` callers).
  - Hold `private readonly audition = new GhostAuditionCoordinator()`, `private byokAbort: AbortController | null = null`, `private agentModal!: AgentBridgeModalView`, `private ghostDiffBar!: GhostDiffBarView`, and `private barReviewPopover!: HTMLElement`.
  - Mount `agentModal.root`, `ghostDiffBar.root`, and `barReviewView.popoverRoot` inside `.jiwa-app`.
  - Subscribe to `this.deps.barReview?.subscribe(...)` on mount (pushing unsubscribe into `this.unsubs`) and sync initial reviews into `EditorSession`.
  - Route `resolveActivePlan(snap)` (`this.audition.resolveActivePlan(snap, this.cachedPlan)`) into `OverlayProjector.project` (both `RenderOverlay` and `executeRender`) and `PlayheadInterpolationStrategy.project` (`UpdatePlayheadFastPath`).
  - Handle Wave 2 effects (`CopyAgentPrompt`, `ValidateAgentReply`, `RunByokCompose`, `ToggleGhostAudition`, `TeardownGhostDiffAudio`, `CommitGhostCommands`, `CommitGhostFullScore`, `FocusScopeElement` for `"AgentModal"`), widen `handleCoreResult`'s `origin` union with `"ghost-accept"`, abort `byokAbort` on modal close / Rehearse / `dispose()`, and call `this.audition.teardown(this.deps.pbCtrl)` inside `dispose()` and before every destructive commit or load.
  - On `Escape` in `Canvas` scope when `snap.activeBarReviewMeasureId !== null`, dismiss the bar-review popover cleanly.
- **`web/src/styles/editor.css`:**
  - Style `[data-testid="agent-bridge-btn"]` inside Group 5 (compact padding matching `Timbre`, preserving `.jiwa-header <= 40px` at `1280x720` and `390x844`).
  - Style `.jiwa-agent-modal` (reusing `.jiwa-modal-backdrop` `z-index: 50`, scrollable `max-height: 85vh`, clean form grid, alert surface using `--lint-hairline` / `--lint-amber-bg`).
  - Style `.jiwa-ghost-diff` translucent markers, `.jiwa-ghost-diff-bar` (`position: fixed; bottom: 16px; left: 50%; transform: translateX(-50%); z-index: 36; pointer-events: auto`), `.jiwa-bar-review-layer` (`position: absolute; inset: 0; pointer-events: none; z-index: 15`), `.jiwa-bar-review-badge` (`pointer-events: auto; position: absolute`), and `.jiwa-bar-review-popover` (`z-index: 37; pointer-events: auto`), all using `tokens.css` variables exclusively.
- **`web/src/main.ts`:**
  - Import `WasmMcpClient` from `./core-client` (the sole composition root bridging `core-client` into `editor/adapters`).
  - Instantiate `mcp = new WasmMcpClient()`, `byok = new ByokComposeAdapter()`, `agentBridge = new BrowserAgentBridgeAdapter(mcp, byok)`, `barReview = new BrowserBarReviewStore()`.
  - Mount `Object.defineProperty(window, "__jiwaExtensions", { value: Object.freeze({ barReview: barReview.createFrozenExtensionSurface() }), configurable: true, enumerable: true })`.
  - Pass `agentBridge` and `barReview` into `new EditorShell({ ... })`.

---

## 4. SOLID Interface Contracts & API Schemas

### 4.1 Consumer-Owned Ports & Adapter Interfaces (ISP `<= 4` Methods)

`web/src/editor/domain/ports.ts` is **untouched** in Wave 3 (frozen at strictly `15` `export interface` blocks + `export type` aliases from Waves 1–2). Every new callback or collaborator contract introduced in Wave 3 satisfies `ISP <= 4`:

| Contract | Location | Methods | ISP Budget |
| :--- | :--- | :---: | :---: |
| `McpScoreBridgePort` *(read-only, Wave 1A)* | `web/src/contracts/agent.ts` | `4` (`validateScore`, `dispatchCommands`, `lintScore`, `compilePlayback`) | `4 / 4` |
| `AgentBridgePort` *(read-only, Wave 1A)* | `web/src/editor/domain/ports.ts` (`export type`) | `3` (`validateReply`, `compileProposedPlayback`, `composeWithByok?`) | `3 / 4` |
| `BarReviewOverlayPort` *(read-only, Wave 1A)* | `web/src/editor/domain/ports.ts` (`export type`) | `4` (`getReviews`, `setReviews`, `clear`, `subscribe`) | `4 / 4` |
| `AgentModalCallbacks` *(new, Wave 3)* | `web/src/editor/adapters/agentBridgeModalView.ts` | `3` (`dispatch`, `onByokSend`, `onCopyError`) | `3 / 4` |
| `GhostDiffBarCallbacks` *(new, Wave 3)* | `web/src/editor/adapters/ghostDiffBarView.ts` | `1` (`dispatch`) | `1 / 4` |
| `BarReviewOverlayCallbacks` *(new, Wave 3)* | `web/src/editor/adapters/barReviewOverlayView.ts` | `2` (`onSelectMeasure`, `onClosePopover`) | `2 / 4` |

### 4.2 Interactive `data-testid` Contract (Oracle Checks 6 & 7 + Support Hooks)

| `data-testid` | Adapter | Role / Visibility Contract |
| :--- | :--- | :--- |
| `agent-bridge-btn` *(Check 6)* | `ChromeHeaderView` (Group 5) | Visible iff Arrange + loaded score + unlocked; hidden in Rehearse / `#s=` |
| `agent-copy-prompt-btn` *(Check 6)* | `AgentBridgeModalView` | Triggers deterministic prompt packet generation + clipboard/fallback |
| `agent-reply-input` *(Check 6)* | `AgentBridgeModalView` | Textarea preserving raw/fenced JSON across validation errors |
| `agent-apply-btn` *(Check 6)* | `AgentBridgeModalView` | Dispatches fail-closed stateless MCP validation |
| `agent-validation-error` | `AgentBridgeModalView` | `role="alert"` container showing stage/code/message + Copy Error button |
| `ghost-diff-audition-btn` *(Check 7)* | `GhostDiffBarView` | Toggles Original vs. Proposed audio with `aria-pressed` |
| `ghost-diff-accept-btn` *(Check 7)* | `GhostDiffBarView` | Stops Proposed audio and commits atomically (`BatchCommand` / `loadJson`) |
| `bar-review-badge` *(Check 7)* | `BarReviewOverlayView` | Per valid reviewed measure in Arrange; strictly `0` nodes in Rehearse / `#s=` |
| `bar-review-popover` | `BarReviewOverlayView` | Read-only review comparison (`textContent` + `<img referrerpolicy="no-referrer">`) |

### 4.3 Frozen Extension Surface (`window.__jiwaExtensions.barReview`)

```ts
export interface FrozenBarReviewExtension {
  readonly setReviews: (items: readonly BarReviewItem[]) => BarReviewMap;
  readonly clear: () => void;
  readonly getReviews: () => BarReviewMap;
}
// Mounted in web/src/main.ts via Object.freeze({ barReview: Object.freeze(...) })
```

---

## 5. 12-Factor App / Agent Compliance

| 12-Factor Principle | `editor-agent-ui` Enforcement |
| :--- | :--- |
| **I. Codebase & II. Dependencies** | Single repo; zero new npm packages; vanilla TypeScript DOM views + browser-native `fetch` |
| **III. Config & Secrets** | BYOK URL, model, and key entered strictly at runtime; volatile memory default; Clear Key wipes memory + opted-in storage; zero hardcoded secrets or cloud URLs |
| **IV. Backing Services** | Stateless `__jiwaMcp` injected at composition root; opt-in `fetch` uses `credentials: "omit"` & `referrerPolicy: "no-referrer"`; `0` idle network calls |
| **VI. Stateless Processes** | Presentation models (`AgentModalViewModel`, `GhostDiffBarViewModel`, `ByokWireCodec`, `BarReviewPageProjection`) are pure functions over immutable DTOs |
| **IX. Disposability** | `EditorShell.dispose()` aborts in-flight BYOK `AbortController`, invokes `GhostAuditionCoordinator.teardown`, unsubscribes `barReview`, and removes listeners |
| **XI. Logs & Deterministic Agent Loop** | Structured `role="alert"` errors with copyable text, polite ARIA live announcements, `0` secret logging, `0` console/page errors, stable `data-testid` hooks |

---

## 6. Domain Design Patterns & Behavioral Richness

Every Wave 3 module avoids anemic `0`-method bags and applies gated patterns from `coding-ontology/v1` only where their Pull Precondition is met:

- **Immutable Presentation Value Objects (`AgentModalViewModel`, `GhostDiffBarViewModel`, `BarReviewPageProjection`):** Project `EditorSnapshot` and `RenderedScore` geometry into display state, diff summary chips, undo-history notices, and responsive percentage badge coordinates with zero DOM reads and zero mutation.
- **Stateful Coordinator / Finite State Machine (`GhostAuditionCoordinator`):** Encapsulates `SD-1` audio state (`proposedPlan`, `loadedPlanSource`, `activeAuditionTrack`), clamped playhead seeking, `loadPlan` vs. `hotSwapPlan` switching, `resolveActivePlan`, and idempotent `teardown` so `EditorShell` stays flat and free of branch soup.
- **Strategy / Wire Codec (`ByokWireCodec`):** Isolates the three BYOK wire protocols (`openai-compatible`, `gemini`, `anthropic`), strict header/query rules (`x-goog-api-key`), response extraction, and secret-scrubbed error mapping behind one pure, testable unit.
- **Encapsulated Vault (`ByokKeyVault`):** Owns volatile-memory default storage, explicit `session`/`local` opt-in persistence, and atomic `clearKey()` wiping with `try/catch` storage resilience.
- **Adapter & Observer Store (`BrowserAgentBridgeAdapter`, `BrowserBarReviewStore`):** Implement domain-owned `AgentBridgePort` (`3` methods) and `BarReviewOverlayPort` (`4` methods) strictly against `web/src/contracts` DTOs so `web/src/editor/**` maintains zero dependency on `web/src/core-client/**`.
- **Composition Root & Facade (`web/src/main.ts`, `EditorShell`):** Wires `WasmMcpClient`, `ByokComposeAdapter`, `BrowserAgentBridgeAdapter`, `BrowserBarReviewStore`, and frozen `window.__jiwaExtensions.barReview` at boot without leaking infrastructure into domain packages.
