# 05b. Implementation Task DAG — `editor-agent-ui` (`byo-agent-compose-ghost-diff-and-review-ports`)

> **Epic:** `byo-agent-compose-ghost-diff-and-review-ports` (`jiwa` — Goal `agent-mcp-byo-and-review-ports`, Vertical Epic 3 of 4)  
> **Domain:** `editor-agent-ui` (Wave 3 — begins after Wave 1 `agent-contracts` & `wasm-mcp-client` and Wave 2 `editor-agent-domain` merge onto `main`)  
> **Exclusive Write Scope:** `web/src/editor/adapters/{agentBridgeModalView,byokComposeAdapter,browserAgentBridgeAdapter,ghostDiffBarView,barReviewOverlayView,browserBarReviewStore,chromeHeaderView,commandPaletteView,svgOverlayRenderer,sheetViewport,editorShell}.ts`, `web/src/styles/editor.css`, `web/src/main.ts`, `web/src/editor/__tests__/{fakes,editorShell.test}.ts`, `web/src/editor/adapters/__tests__/{agentBridgeUi,chromeViews}.test.ts`  
> **Must Never Touch:** `web/src/editor/domain/**`, `web/src/contracts/**`, `web/src/core-client/**`, `web/e2e/**`, `pkg/**`, `cmd/**`, `docs/ontology.cue`, `scripts/goal-agent-mcp-oracle.sh`, `scripts/goal-verify.sh`, `testdata/corpus/**`, `.bizwf/goals/**`, `.github/workflows/**`, `Makefile`, `go.mod`, `go.sum`  
> **Design Source:** [05a-trd-ii.md](./05a-trd-ii.md) | **State Machine:** [05a-editor-agent-ui-state.excalidraw](../../diagrams/05a-editor-agent-ui-state.excalidraw) | **Independent Fixtures:** [03c-test-fixtures.md](../../03c-test-fixtures.md)

---

## Task Execution Order & Dependency DAG

Execution order: `[UI1, UI2] -> [UI3, UI4] -> UI5 -> UI6 -> UI7 -> UI8`.

- `UI1` implements `ByokComposeAdapter` (`ByokWireCodec`), `BrowserAgentBridgeAdapter` (structural `McpScoreBridgePort`, custom-pack follow-up `lintScore`, zero `core-client` imports), and `BrowserBarReviewStore` (frozen `window.__jiwaExtensions.barReview` factory) (`FIX-AC4-01..02`, `FIX-AC5-02`, `FIX-AC6-02..04`, `FIX-AC10-01`).
- `UI2` mounts Arrange-only `[data-testid="agent-bridge-btn"]` inside Group 5 (`paletteGroup`) of `ChromeHeaderView` (`<= 40px`, strictly `6` groups) and adds the Arrange-only `"Open BYO-Agent Bridge"` entry to `CommandPaletteView` (`FIX-AC1-01..03`).
- `UI3` implements `AgentBridgeModalView` (`AgentModalViewModel`, `ByokKeyVault`, sync prompt preview + clipboard fallback, fail-closed alert + Copy Error preserving draft, collapsible BYOK drawer) and `GhostDiffBarView` (`GhostDiffBarViewModel`, summary chips, undo hint, A/B audition/accept/cancel, Rehearse `replaceChildren()`) (`FIX-AC2-01..03`, `FIX-AC3-02..03`, `FIX-AC4-02`, `FIX-AC6-01`, `FIX-AC9-02`, `FIX-AC11-01..02`).
- `UI4` implements `BarReviewOverlayView` (`BarReviewPageProjection`, `textContent`-only popover, sanitized `<img referrerpolicy="no-referrer">`, Rehearse `replaceChildren()`), extends `SvgOverlayRenderer` with `<g class="jiwa-ghost-diff">`, updates `SheetViewport` for virtualized overlay + badge replay and badge pointer-guard, and adds all Wave 3 styling to `web/src/styles/editor.css` (`FIX-AC7-02..04`, `FIX-AC10-01..04`, `FIX-AC11-01..03`).
- `UI5` integrates `GhostAuditionCoordinator`, centralized `teardownGhostDiffAudio`, `AgentBridgeModalView`, `GhostDiffBarView`, `BarReviewOverlayView`, `"AgentModal"` focus routing, BYOK `AbortController`, and `"ghost-accept"` commit handling into `EditorShell`, and wires `WasmMcpClient`, `BrowserAgentBridgeAdapter`, `BrowserBarReviewStore`, and frozen `window.__jiwaExtensions.barReview` strictly inside `web/src/main.ts` (`FIX-AC2-01..03`, `FIX-AC8-01..03`, `FIX-AC9-01..03`, `FIX-AC11-01..03`).
- `UI6` adds unit test suites (`agentBridgeUi.test.ts` and `chromeViews.test.ts` extensions) covering `ByokWireCodec`, `ByokKeyVault`, `ByokComposeAdapter`, `BrowserAgentBridgeAdapter`, `BrowserBarReviewStore`, `AgentBridgeModalView`, `GhostDiffBarView`, `BarReviewOverlayView`, `SvgOverlayRenderer` ghost diff, `SheetViewport` virtualized replay, and Group 5 / `Cmd+K` Arrange-only visibility (`FIX-AC1`, `FIX-AC3`, `FIX-AC5`, `FIX-AC6`, `FIX-AC7`, `FIX-AC10`).
- `UI7` updates `web/src/editor/__tests__/fakes.ts` (`FakeAgentBridge`, `FakeBarReviewStore`, plan tracking on `FakePlayback`) and extends `web/src/editor/__tests__/editorShell.test.ts` covering `"AgentModal"` shortcut isolation + `Escape`, Copy Prompt fallback, fail-closed invalid JSON, Command[] `BatchCommand` Accept + 1-step Undo, full-score Accept (`origin: "ghost-accept"`) + 1-step Undo, A/B audition (`loadPlan`, `hotSwapPlan`, playhead sync, `compile_playback` error), Bar-Review XSS/SSRF stripping, and Rehearse `0`-node airgap (`FIX-AC2`, `FIX-AC4`, `FIX-AC8`, `FIX-AC9`, `FIX-AC11`).
- `UI8` runs the full Wave 3 certification gate (`bizwf ontology check --json`, typecheck, full Vitest suite including `domainPurity.test.ts` & `valueObjects.test.ts`, Vite build, static zero-secret & zero-`core-client`-import scan, and protected/out-of-scope zero-diff audit, `FIX-AC6-04`, `FIX-AC12-01..03`, `FIX-AC13-01`).

---

### `UI1` — Build `ByokComposeAdapter`, `BrowserAgentBridgeAdapter` & `BrowserBarReviewStore` (`FIX-AC4-01..02`, `FIX-AC5-02`, `FIX-AC6-02..04`, `FIX-AC10-01`)

- **deps:** `[]`
- **blast_radius:**
  - `web/src/editor/adapters/byokComposeAdapter.ts`
  - `web/src/editor/adapters/browserAgentBridgeAdapter.ts`
  - `web/src/editor/adapters/browserBarReviewStore.ts`
- **oracle:**
  ```bash
  npm --prefix web run typecheck && bizwf ontology check --json
  ```
- **done_when:**
  - `byokComposeAdapter.ts` exports pure `ByokWireCodec` (`buildRequest`, `extractReplyText`, `mapFetchError`) and `ByokComposeAdapter` (injectable `fetchImpl`, `0` network calls on construction/idle).
  - `ByokWireCodec.buildRequest` validates endpoints via Wave 2 `AgentBridgePolicy.validateByokEndpointUrl` (`https:` or loopback `http:` only), frames `openai-compatible`, `gemini` (`x-goog-api-key` header only, never query string), and `anthropic` requests with `credentials: "omit"` and `referrerPolicy: "no-referrer"`, and scrubs API key bytes from CORS/offline `TypeError` messages.
  - `browserAgentBridgeAdapter.ts` implements `AgentBridgePort` (`3` methods) accepting structural `McpScoreBridgePort` from `../../contracts` (**zero** imports from `../../core-client`), routes `commands` + active custom rule pack via `dispatchCommands(score, commands, "none")` followed statelessly by `lintScore(proposedScore, { customJson })`, and compiles Proposed playback statelessly via `compilePlayback`.
  - `browserBarReviewStore.ts` implements `BarReviewOverlayPort` (`4` methods: `getReviews`, `setReviews`, `clear`, `subscribe`), sanitizes items via Wave 2 `BarReviewPolicy`, and exposes `createFrozenExtensionSurface()` returning `Object.freeze({ setReviews, clear, getReviews })`.
  - Zero forbidden credential prefixes or hardcoded commercial cloud URLs appear in any of the three files; every file stays `<= 350` lines.

---

### `UI2` — Mount Group 5 `[data-testid="agent-bridge-btn"]` & Arrange-Only `Cmd+K` Entry (`FIX-AC1-01..03`)

- **deps:** `[]`
- **blast_radius:**
  - `web/src/editor/adapters/chromeHeaderView.ts`
  - `web/src/editor/adapters/commandPaletteView.ts`
- **oracle:**
  ```bash
  npm --prefix web run typecheck && npm --prefix web run test -- editor/adapters/__tests__/chromeViews.test.ts
  ```
- **done_when:**
  - `ChromeHeaderView` mounts `[data-testid="agent-bridge-btn"]` inside `[data-control-group="palette"]` beside `Cmd+K` and `Timbre`, preserving strictly `6` `.jiwa-header-control` groups and `1` `[data-control-group="transport"] button`.
  - `agent-bridge-btn` is visible iff `snap.posture === "arrange" && snap.score !== null && !snap.rehearsal.readOnlyHashLock`, syncs `aria-expanded`/`aria-pressed`/`is-active` to `snap.agentModalOpen`, and opens the BYO-Agent modal on click.
  - `CommandPaletteView` adds `"Open BYO-Agent Bridge"` filtered strictly to Arrange posture with a loaded unlocked score (hidden in Rehearse and `#s=` read-only links).
  - Existing `chromeViews.test.ts` assertions continue to pass unmodified.

---

### `UI3` — Build `AgentBridgeModalView` (`ByokKeyVault`) & `GhostDiffBarView` (`FIX-AC2-01..03`, `FIX-AC3-02..03`, `FIX-AC4-02`, `FIX-AC6-01`, `FIX-AC9-02`, `FIX-AC11-01..02`)

- **deps:** `["UI1"]`
- **blast_radius:**
  - `web/src/editor/adapters/agentBridgeModalView.ts`
  - `web/src/editor/adapters/ghostDiffBarView.ts`
- **oracle:**
  ```bash
  npm --prefix web run typecheck
  ```
- **done_when:**
  - `agentBridgeModalView.ts` exports pure `AgentModalViewModel`, `ByokKeyVault` (volatile `"memory"` default, explicit opt-in `"session"`/`"local"`, atomic `clearKey()`), and `AgentBridgeModalView` (`role="dialog"`, `aria-modal="true"`).
  - Exposes `[data-testid="agent-copy-prompt-btn"]`, readonly `[data-testid="agent-prompt-preview"]` (updated synchronously before clipboard write and auto-expanded on clipboard failure), `[data-testid="agent-reply-input"]` (preserved intact across errors and ticks), `[data-testid="agent-apply-btn"]`, `[data-testid="agent-validation-error"]` (`role="alert"` + Copy Error button), and collapsible BYOK drawer (`openai-compatible`, `gemini`, `anthropic` with empty defaults, Clear Key, and explicit Send).
  - `ghostDiffBarView.ts` exports pure `GhostDiffBarViewModel` (summary chips, non-blocking full-score undo-history notice, A/B audition label/ARIA) and `GhostDiffBarView` exposing `[data-testid="ghost-diff-audition-btn"]`, `[data-testid="ghost-diff-accept-btn"]`, and Cancel; calls `replaceChildren()` and hides (`0` child nodes) whenever `posture !== "arrange" || ghostDiff === null`.
  - Zero `innerHTML` usage with user/error data, zero hardcoded cloud URLs or forbidden secret prefixes, and both files stay `<= 350` lines.

---

### `UI4` — Build `BarReviewOverlayView`, Extend `SvgOverlayRenderer` & `SheetViewport`, & Style CSS (`FIX-AC7-02..04`, `FIX-AC10-01..04`, `FIX-AC11-01..03`)

- **deps:** `["UI1"]`
- **blast_radius:**
  - `web/src/editor/adapters/barReviewOverlayView.ts`
  - `web/src/editor/adapters/svgOverlayRenderer.ts`
  - `web/src/editor/adapters/sheetViewport.ts`
  - `web/src/styles/editor.css`
- **oracle:**
  ```bash
  npm --prefix web run typecheck && npm --prefix web run test -- editor/adapters/__tests__/viewportAndFile.test.ts
  ```
- **done_when:**
  - `barReviewOverlayView.ts` exports pure `BarReviewPageProjection` and `BarReviewOverlayView` rendering pointer-enabled `[data-testid="bar-review-badge"]` buttons per valid `MeasureHitBox` in Arrange posture and a read-only popover using `textContent` exclusively (`0` `innerHTML`) and `<img referrerpolicy="no-referrer">` only for sanitized `data:image/*` or `blob:` URIs. On Rehearse switch or `score === null`, calls `replaceChildren()` on every page layer and popover (`0` visible nodes).
  - `SvgOverlayRenderer.renderOverlays` renders `model.ghostDiff` under `<g class="jiwa-ghost-diff">` inside `.jiwa-overlay` (`pointer-events: none`) with translucent added/modified/removed noteheads, ledger lines, removed-measure strike-through rects, and dashed `+N bars` stub, clearing automatically via `staticGroup.replaceChildren()` when empty or in Rehearse.
  - `SheetViewport` caches `lastOverlayModels` and replays both the page's SVG overlay and its `.jiwa-bar-review-layer` inside `hydratePage(...)` (supporting `> 4`-page virtualization with `0` WASM re-validation), and ignores `pointerdown` events originating inside `.jiwa-bar-review-layer` or `.jiwa-bar-review-popover`.
  - `web/src/styles/editor.css` styles `.jiwa-agent-modal`, `.jiwa-ghost-diff`, `.jiwa-ghost-diff-bar` (`z-index: 36`), `.jiwa-bar-review-layer` (`z-index: 15`), `.jiwa-bar-review-badge`, and `.jiwa-bar-review-popover` (`z-index: 37`) strictly using `tokens.css` variables while preserving `.jiwa-header <= 40px` at desktop and mobile breakpoints.

---

### `UI5` — Wire `GhostAuditionCoordinator`, `EditorShell` Effects/Airgap & `web/src/main.ts` (`FIX-AC2-01..03`, `FIX-AC8-01..03`, `FIX-AC9-01..03`, `FIX-AC11-01..03`)

- **deps:** `["UI2", "UI3", "UI4"]`
- **blast_radius:**
  - `web/src/editor/adapters/editorShell.ts`
  - `web/src/main.ts`
- **oracle:**
  ```bash
  npm --prefix web run typecheck && bizwf ontology check --json && npm --prefix web run test -- editor/__tests__/editorShell.test.ts
  ```
- **done_when:**
  - `EditorShellDeps` adds optional `agentBridge?: AgentBridgePort` and `barReview?: BarReviewOverlayPort`, keeping every existing `editorShell.test.ts` caller green.
  - `GhostAuditionCoordinator` tracks `proposedPlan`, `loadedPlanSource`, and `activeAuditionTrack`, feeds `resolveActivePlan(snap)` to BOTH `OverlayProjector.project` and `PlayheadInterpolationStrategy.project`, calls `pbCtrl.unlock()` synchronously on audition toggle, uses `loadPlan` + clamped `play(fromSec)` from stopped/paused and `hotSwapPlan` when playing, and handles `compileProposedPlayback` failures gracefully without corrupting state.
  - Centralized `teardownGhostDiffAudio` runs BEFORE `CommitGhostCommands` (`BatchCommand`) and `CommitGhostFullScore` (`loadJson`, `origin: "ghost-accept"`), and on Cancel, Rehearse switch, `#s=` boot, score load, manual Undo/Redo, and `dispose()`.
  - `EditorShell` handles `CopyAgentPrompt`, `ValidateAgentReply`, `RunByokCompose` (with `AbortController` cancelled on close/Rehearse/`dispose()`), `ToggleGhostAudition`, `TeardownGhostDiffAudio`, `CommitGhostCommands`, `CommitGhostFullScore`, `"AgentModal"` focus routing (`0` canvas shortcuts, `Escape` -> `.jiwa-sheet`), `barReview.subscribe` hydration/cleanup, and `Escape` dismissal of active Bar-Review popovers.
  - `web/src/main.ts` (and ONLY `web/src/main.ts`) instantiates `WasmMcpClient`, wraps it in `BrowserAgentBridgeAdapter(mcp, new ByokComposeAdapter())`, creates `BrowserBarReviewStore`, mounts frozen `window.__jiwaExtensions.barReview`, and injects `agentBridge` and `barReview` into `EditorShell`.
  - `bizwf ontology check --json` passes with `0` diagnostics (`0` `core-client` imports in `web/src/editor/**`).

---

### `UI6` — Author Adapter, Codec, Overlay & Header Unit Tests (`FIX-AC1`, `FIX-AC3`, `FIX-AC5`, `FIX-AC6`, `FIX-AC7`, `FIX-AC10`)

- **deps:** `["UI5"]`
- **blast_radius:**
  - `web/src/editor/adapters/__tests__/agentBridgeUi.test.ts`
  - `web/src/editor/adapters/__tests__/chromeViews.test.ts`
- **oracle:**
  ```bash
  npm --prefix web run typecheck && npm --prefix web run test -- editor/adapters/__tests__/agentBridgeUi.test.ts editor/adapters/__tests__/chromeViews.test.ts
  ```
- **done_when:**
  - `agentBridgeUi.test.ts` (jsdom) verifies:
    1. `ByokWireCodec` & `ByokComposeAdapter`: all 3 protocol framings, `x-goog-api-key` header (never query param), `credentials: "omit"`, `referrerPolicy: "no-referrer"`, endpoint scheme allowlist (`https:` & loopback `http:` only), zero idle `fetch`, CORS/offline `TypeError` secret-scrubbed alert, and `AbortSignal` cancellation.
    2. `ByokKeyVault`: `"memory"` default leaving `sessionStorage`/`localStorage` untouched, opt-in persistence, and `clearKey()` wiping memory + Web Storage.
    3. `BrowserAgentBridgeAdapter`: stateless `validateReply` for `commands`, `commands` + custom rule pack (`dispatchCommands(..., "none")` -> `lintScore(..., { customJson })`), `full-score`, protocol/domain error mapping, and `compileProposedPlayback`.
    4. `AgentBridgeModalView`: sync prompt preview + rejected clipboard auto-expand fallback, draft preservation on error, `role="alert"` + Copy Error button.
    5. `GhostDiffBarView`, `SvgOverlayRenderer`, `SheetViewport`: summary chips, full-score undo hint, `<g class="jiwa-ghost-diff">` rendering + `+N bars` stub, virtualized page `hydratePage` overlay + badge replay, and Rehearse `replaceChildren()` (`0` children).
    6. `BarReviewOverlayView` & `BrowserBarReviewStore`: frozen extension surface, valid `data:image/*` & `blob:` `<img referrerpolicy="no-referrer">`, rejection of `https:`/`http:`/`javascript:`/`data:text/html`, `textContent` XSS defense (`<img onerror=...>` rendered as plain text), unknown `measureId` filtering, and Rehearse `0`-node cleanup.
  - `chromeViews.test.ts` verifies Group 5 `[data-testid="agent-bridge-btn"]` (`<= 6` groups, Arrange visibility, Rehearse & `#s=` hidden) and `CommandPaletteView` `"Open BYO-Agent Bridge"` Arrange-only parity.

---

### `UI7` — Extend `fakes.ts` & `editorShell.test.ts` for Full Shell Integration (`FIX-AC2`, `FIX-AC4`, `FIX-AC8`, `FIX-AC9`, `FIX-AC11`)

- **deps:** `["UI5"]`
- **blast_radius:**
  - `web/src/editor/__tests__/fakes.ts`
  - `web/src/editor/__tests__/editorShell.test.ts`
- **oracle:**
  ```bash
  npm --prefix web run typecheck && npm --prefix web run test -- editor/__tests__/editorShell.test.ts
  ```
- **done_when:**
  - `fakes.ts` exports `FakeAgentBridge` (implementing `AgentBridgePort`) and `FakeBarReviewStore` (implementing `BarReviewOverlayPort`) and records `lastLoadedPlan`, `lastHotSwappedPlan`, and `playFromSecs` on `FakePlayback` without breaking any existing test.
  - `editorShell.test.ts` verifies end-to-end shell behavior:
    1. `"AgentModal"` focus lock: `a`–`g`, `Space`, `\`, `Cmd+Z` across text input, textarea, checkbox, select, and button produce `0` score/transport/posture changes; `Escape` closes modal and restores `.jiwa-sheet` focus.
    2. Fail-closed invalid reply leaves live score & undo history untouched and preserves draft text.
    3. Valid `Command[]` reply enters Ghost-Diff -> Audition toggle unlocks audio, loads Proposed plan (`loadPlan` + clamped `play`), live toggle while playing invokes `hotSwapPlan` and syncs playhead projector, `compileProposedPlayback` failure stays safely on `"original"` -> Accept runs `teardownGhostDiffAudio` then dispatches 1 `BatchCommand` -> single Undo reverts atomically.
    4. Full-score reply commits via `"ghost-accept"` preserving rehearsal mix/loop and supports 1-step Undo/Redo rollback.
    5. Switching `Arrange -> Rehearse` (mid-modal, mid-audition, and with Bar-Review popover open) aborts BYOK, stops Proposed audio, restores `"original"`, and leaves `0` visible agent, ghost-diff, or `[data-testid="bar-review-badge"]` DOM nodes.

---

### `UI8` — Full Wave 3 Quality, Ontology, Secret-Scan & Boundary Gate (`FIX-AC6-04`, `FIX-AC12-01..03`, `FIX-AC13-01`)

- **deps:** `["UI6", "UI7"]`
- **blast_radius:**
  - `web/dist/**` *(build verification artifact, gitignored)*
- **oracle:**
  ```bash
  bizwf ontology check --json && npm --prefix web run typecheck && npm --prefix web run test && npm --prefix web run build && ! grep -rn "core-client" web/src/editor/ && python3 -c '
import os, sys
bad_toks = ("sk-" + "proj-", "AIza" + "Sy", "AK" + "IA", "api.openai.com", "generativelanguage.googleapis.com", "api.anthropic.com")
hits = []
for root, _, files in os.walk("web/src"):
    if "__tests__" in root:
        continue
    for f in files:
        if not f.endswith((".ts", ".tsx")):
            continue
        txt = open(os.path.join(root, f), encoding="utf-8").read()
        for tok in bad_toks:
            if tok in txt:
                hits.append(f"{root}/{f}:{tok}")
if hits:
    print("\n".join(hits)); sys.exit(1)
print("OK: zero forbidden secrets or cloud URLs")
' && test -z "$(git diff --name-only main...HEAD -- web/src/editor/domain web/src/contracts web/src/core-client web/e2e pkg cmd docs/ontology.cue scripts/goal-agent-mcp-oracle.sh scripts/goal-verify.sh testdata/corpus .bizwf/goals .github/workflows Makefile go.mod go.sum)"
  ```
- **done_when:**
  - `bizwf ontology check --json` exits `0` with `0` diagnostics.
  - `npm --prefix web run typecheck`, `npm --prefix web run test` (including `domainPurity.test.ts`, `valueObjects.test.ts` with strictly `15` `export interface` blocks, `agentBridgeUi.test.ts`, `chromeViews.test.ts`, and `editorShell.test.ts`), and `npm --prefix web run build` all exit `0`.
  - Zero occurrences of `core-client` imports inside `web/src/editor/**`.
  - Zero forbidden credential prefixes or hardcoded commercial cloud URLs in non-test `web/src/**`, and all 7 oracle-required `data-testid` hooks (`agent-bridge-btn`, `agent-copy-prompt-btn`, `agent-reply-input`, `agent-apply-btn`, `ghost-diff-audition-btn`, `ghost-diff-accept-btn`, `bar-review-badge`) are present in non-test `web/src/**`.
  - Zero diff outside Wave 3 Exclusive Write Scope (all domain, contract, core-client, E2E, Go, and protected paths strictly untouched).
