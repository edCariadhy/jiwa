# 01. Destination Document — `byo-agent-compose-ghost-diff-and-review-ports`

> **Epic:** `byo-agent-compose-ghost-diff-and-review-ports` (`jiwa` — Goal `agent-mcp-byo-and-review-ports`, `.bizwf/goals/agent-mcp-byo-and-review-ports/charter.md`, Vertical Epic 3 of 4)  
> **Workflow Track:** `--type swe` (multi-domain web architecture spanning Open Extension Port contracts `web/src/contracts/**`, stateless WASM MCP client `web/src/core-client/**`, pure editor domain policies & overlay projection `web/src/editor/domain/**`, Arrange-only modal/ghost-diff/bar-review UI adapters `web/src/editor/adapters/**`, styling, and offline Playwright E2E `web/e2e/agent-byo-and-review.spec.ts`)  
> **Classification:** `dev_needed: true` | `fe_needed: true` | `state_diagram_needed: true`

- **Goal:** `agent-mcp-byo-and-review-ports` (`.bizwf/goals/agent-mcp-byo-and-review-ports/charter.md`)
- **Rationale:** Deliver both remaining oracle checks (`check:e2e-byo-agent-byok-and-rehearse-airgap` and `check:e2e-ghost-diff-and-bar-review-port`) in one cohesive multi-domain `swe` epic. Ghost-Note Diff & A/B Audition directly previews the Commands proposed by BYO-Agent Paste & Apply / BYOK Compose via the stateless WASM MCP router shipped in Epic 1, and both checks share `web/e2e/agent-byo-and-review.spec.ts` and the Arrange-only editor shell/overlay contracts. Completing both in Epic 3 advances the oracle from `5/7` (`71.43%`) to `7/7` (`100.0%`) while keeping 1 epic slot in reserve within the 4-epic budget.

## Target Paths

- `web/src/contracts/**`
- `web/src/core-client/**`
- `web/src/editor/domain/**`
- `web/src/editor/adapters/**`
- `web/src/editor/__tests__/**`
- `web/src/styles/editor.css`
- `web/src/main.ts`
- `web/e2e/agent-byo-and-review.spec.ts`
- `docs/epics/byo-agent-compose-ghost-diff-and-review-ports/**`

## Verification Criteria

- Mount Arrange-only `[data-testid="agent-bridge-btn"]` inside existing `ChromeHeaderView` Group 5 plus a `Cmd+K` command palette entry while keeping `.jiwa-header` height `<= 40px`, `.jiwa-header-control` count `<= 6`, and `0` visible agent/diff DOM nodes in Rehearse posture.
- Implement the BYO-Agent & browser-local BYOK Compose modal with `[data-testid="agent-copy-prompt-btn"]` (building a self-contained prompt packet with instruction, compact `.jiwa.json` snapshot, active rule-pack lint diagnostics, and strict JSON reply contract), `[data-testid="agent-reply-input"]`, and `[data-testid="agent-apply-btn"]` validating pasted Score or Command-array JSON fail-closed via stateless WASM MCP/Core before mutation and showing a copyable validation error without corrupting the score on failure.
- Support optional browser-local BYOK Compose (OpenAI-compatible, Gemini, or Anthropic API keys stored only in browser memory/storage on explicit user trigger) with zero server proxy, zero hardcoded secrets or external cloud URLs, and zero network requests during offline boot, editing, or E2E testing.
- Implement provider-agnostic Open Extension Ports in `web/src/contracts/**` and `web/src/editor/domain/ports.ts` (declaring `AgentBridgePort` and `BarReviewOverlayPort` as `export type` aliases to strictly preserve the 15 `export interface` ISP invariant verified by `valueObjects.test.ts`).
- Implement Ghost-Note Diff translucent canvas preview with A/B playback audition (`[data-testid="ghost-diff-audition-btn"]` toggling Original vs. Proposed playback plans compiled statelessly) and undoable commit (`[data-testid="ghost-diff-accept-btn"]`).
- Implement the narrow read-only Bar-Level Review & Crop Overlay slot (`measureId -> { severity, message, cropImageUrl? }`) rendering `[data-testid="bar-review-badge"]` indicators and optional cropped source-scan comparison popover with zero commercial provider lock-in.
- `npm --prefix web run typecheck` and `npm --prefix web run test` pass with full unit coverage for prompt building, fail-closed validation, ghost-diff projection, bar-review overlay mapping, `domainPurity.test.ts`, and `valueObjects.test.ts`.
- Playwright E2E `web/e2e/agent-byo-and-review.spec.ts` passes offline and `./scripts/goal-agent-mcp-oracle.sh` achieves `7/7` checks (`BIZWF_ORACLE_METRIC=100.0`, `threshold_ok=True`) alongside `./scripts/goal-verify.sh` with zero modifications to `pkg/core/**` or Forbidden Paths.

## Charter Path Guardrails (Hard Proof Gate)

- **Allowed Paths:** `pkg/mcp/**`, `cmd/**`, `web/src/**`, `web/e2e/**`, `web/public/llms.txt`, `web/public/ai.json`, `docs/epics/**`, `README.md`
- **Forbidden Paths:** `scripts/goal-agent-mcp-oracle.sh`, `scripts/goal-verify.sh`, `testdata/corpus/**`, `docs/ontology.cue`
- **Protected Paths:** `.bizwf/goals/**`, `docs/ontology.cue`, `.github/workflows/**`, `Makefile`, `go.mod`, `go.sum`, `scripts/goal-agent-mcp-oracle.sh`, `scripts/goal-verify.sh`
- Any file outside Allowed Paths or matching Forbidden/Protected Paths fails post-epic proof verification.

---

# 01. Destination Document

## Essential Problem & Outcome

### The Problem
Epics 1 and 2 shipped the deterministic pure-Go MCP engine (`pkg/mcp`), the browser WASM MCP bridge (`globalThis.__jiwaMcp.handleMcpRequest`), and static agent discovery manifests (`llms.txt`, `ai.json`), bringing `./scripts/goal-agent-mcp-oracle.sh` to `5/7` (`71.43%`). However, arrangers using the `jiwa` web editor still cannot collaborate with external AI agents or inspect bar-level review feedback safely inside the app:
1. **No In-App BYO-Agent / BYOK Compose Workflow:** Users have no structured way to export a self-contained prompt packet (instruction + compact `.jiwa.json` + active rule-pack lint diagnostics + strict JSON reply contract), paste back a Score or `Command[]` proposal, or invoke an optional browser-local BYOK provider without risking silent score corruption.
2. **No Safe Preview & A/B Audition Before Commit (Ghost-Note Diff):** Directly mutating `__jiwaCore` from an untrusted agent reply breaks the arranger's trust — users need to see proposed changes translucently overlaid on the sheet, toggle A/B playback between Original and Proposed plans compiled statelessly, and commit atomically as a single undoable step (or reject cleanly).
3. **No Provider-Agnostic Bar-Review Overlay Slot:** External OMR/engraving/review tools have no narrow, read-only port (`measureId -> { severity, message, cropImageUrl? }`) to surface bar-level findings and cropped source-scan comparisons without commercial lock-in or polluting Rehearse posture.

### Target Outcome & Measurable Exit Criteria
Deliver the **Arrange-only BYO-Agent / BYOK Compose Modal**, **Ghost-Note Diff & A/B Audition**, and **Bar-Level Review & Crop Overlay Port** on top of the stateless WASM MCP bridge, advancing `./scripts/goal-agent-mcp-oracle.sh` from **`5/7` (`71.43%`) to `7/7` (`100.0%`)** with zero backend infrastructure, zero network requests during offline boot/editing/E2E, and zero modifications to `pkg/core/**`.

- **Measurable Exit Criteria:**
  1. **Chrome Detox & Rehearse Posture Airgap:** `[data-testid="agent-bridge-btn"]` mounts inside `ChromeHeaderView` Group 5 (`paletteGroup`) alongside a `Cmd+K` palette entry; `.jiwa-header` height remains `<= 40px` and `.jiwa-header-control` count remains `<= 6`. Switching to Rehearse posture immediately hides `[data-testid="agent-bridge-btn"]`, closes any active modal/diff/review popover, restores Original playback if auditioning Proposed, and leaves `0` visible agent, ghost-diff, or bar-review DOM/SVG nodes.
  2. **BYO-Agent Prompt Packet, Fail-Closed Paste & Apply, and Optional BYOK:**
     - `[data-testid="agent-copy-prompt-btn"]` builds and copies a self-contained prompt packet containing the user instruction, compact `.jiwa.json` snapshot, active rule-pack lint diagnostics, and strict JSON reply contract (`Command[]` or `.jiwa.json` `ScoreDTO`).
     - `[data-testid="agent-reply-input"]` + `[data-testid="agent-apply-btn"]` validate pasted JSON fail-closed through the stateless WASM MCP bridge (`dispatch_commands` for Command arrays, `validate_score` for full Score JSON) before touching `__jiwaCore`; invalid JSON or domain-rejected commands surface a copyable structured validation error with zero mutation to the live score or undo history.
     - Optional browser-local BYOK Compose (OpenAI-compatible, Gemini, Anthropic) stores credentials only in browser memory/storage on explicit user trigger, with zero server proxy, zero hardcoded secret tokens or external cloud URLs, and zero network requests unless explicitly triggered by the user.
  3. **Open Extension Ports & ISP Preservation:** `web/src/contracts/**` and `web/src/editor/domain/ports.ts` expose provider-agnostic `AgentBridgePort` and `BarReviewOverlayPort` contracts declared as `export type` aliases in `ports.ts`, strictly preserving the `15` `export interface` (`<= 4` methods each) invariant in `valueObjects.test.ts` and the `<= 500 LOC` + zero-DOM purity gate in `domainPurity.test.ts`.
  4. **Ghost-Note Diff & A/B Audition:** Validated proposals enter a translucent Ghost-Note Diff preview over affected measures/events; `[data-testid="ghost-diff-audition-btn"]` toggles A/B playback between Original and statelessly-compiled Proposed `PlaybackPlan`s; `[data-testid="ghost-diff-accept-btn"]` commits atomically (`BatchCommand` for Command arrays, `loadJson` for full Score) so a single `Cmd+Z` reverts cleanly, and Cancel/Reject restores Original state and playback.
  5. **Bar-Level Review & Crop Overlay Slot:** Read-only `BarReviewOverlayPort` (`measureId -> { severity, message, cropImageUrl? }`) renders `[data-testid="bar-review-badge"]` indicators on affected measures in Arrange posture and opens a read-only cropped source-scan comparison popover on click (supporting offline `data:`/`blob:` URIs with zero commercial provider lock-in).
  6. **Full Verification Gate:** `npm --prefix web run typecheck`, `npm --prefix web run test`, `npx playwright test e2e/agent-byo-and-review.spec.ts` (offline), `./scripts/goal-agent-mcp-oracle.sh` (`7/7`, `BIZWF_ORACLE_METRIC=100.0`, `threshold_ok=True`), and `./scripts/goal-verify.sh` all pass.

---

## Falsification & Scope (`dev_needed`)

### Classification Rationale
- **`--type swe`**: Multi-domain frontend & contract architecture spanning `web/src/contracts/**`, `web/src/core-client/**`, `web/src/editor/domain/**`, `web/src/editor/adapters/**`, CSS, unit tests, and Playwright E2E.
- **`dev_needed: true` | `fe_needed: true`**: Delivers interactive browser UI, SVG/HTML overlays, playback plan switching, and offline E2E verification.
- **`state_diagram_needed: true`**: Deliberate opt-in. This epic introduces three coupled stateful lifecycles with explicit safety gates: (1) BYO-Agent/BYOK Modal (`Closed -> Open -> Validating -> ValidationError | GhostDiffPreview`), (2) Ghost-Note Diff & A/B Audition (`Idle -> Previewing[Original | Proposed] -> Accepted | Cancelled | AirgappedByRehearse`), and (3) Bar-Review Overlay (`Empty -> Populated -> CropPopoverOpen -> ClearedInRehearse`). Stage 2/4 specs must model these transitions explicitly to prevent playback-plan leaks or stale overlays across posture switches.

### Anti-Agreement Challenges & Zero-Code Falsification Findings
A zero-code audit of `web/src/editor/domain/{ports,editorSession,overlayProjector}.ts`, `web/src/editor/domain/__tests__/{domainPurity,valueObjects}.test.ts`, `web/src/editor/adapters/{chromeHeaderView,commandPaletteView,svgOverlayRenderer}.ts`, `web/src/core-client/{wasmClient,wasmLoader,types}.ts`, `web/e2e/helpers/offlineHarness.ts`, `pkg/mcp/tools.go`, and `scripts/goal-agent-mcp-oracle.sh` surfaced **eight concrete engineering traps**:

1. **Exact 15-Interface ISP Ratchet (`web/src/editor/domain/ports.ts` & `valueObjects.test.ts:442`):**
   - *Empirical finding:* `valueObjects.test.ts` regex-counts `export interface \w+\s*\{[^}]+\}` in `web/src/editor/domain/ports.ts` and fails if the count is not **exactly `15`** or any interface exceeds `4` methods.
   - *Decision:* Declare `AgentBridgePort` and `BarReviewOverlayPort` strictly as `export type ... = { ... }` aliases in `web/src/editor/domain/ports.ts` (following `TimbreStoragePort` and `RulePackPort`), keeping `export interface` count locked at `15`.
2. **`editorSession.ts` 481 / 500 LOC Ceiling & Domain Purity Gate (`domainPurity.test.ts`):**
   - *Empirical finding:* `web/src/editor/domain/editorSession.ts` is already **481 LOC** — only **19 lines** below the hard `500 LOC` per-file ratchet enforced across `web/src/editor/domain/*.ts` by `domainPurity.test.ts`, which also bans `window`, `document`, `HTMLElement`, `SVGElement`, `AudioContext`, `requestAnimationFrame`, `verovio`, `__jiwaCore`, `../adapters/`, and duplicate `class Rational`.
   - *Decision:* Place all new pure domain logic in dedicated policy modules (`agentBridgePolicy.ts`, `ghostDiffPolicy.ts`, `barReviewPolicy.ts`, each `< 350 LOC`) with thin delegation hooks in `editorSession.ts` (strictly `<= 500 LOC`), and keep `globalThis.__jiwaMcp`, `fetch`, and storage strictly inside `web/src/core-client/` and `web/src/editor/adapters/`.
3. **Stateless WASM MCP Isolation vs. Live `__jiwaCore` Session (`wasmClient.ts`, `pkg/mcp/tools.go`):**
   - *Empirical finding:* `WasmScoreCoreClient` only wraps `globalThis.__jiwaCore` (stateful editor session). Validating or previewing an agent reply against `__jiwaCore` directly would mutate the live score and pollute the undo stack. Meanwhile, `globalThis.__jiwaMcp.handleMcpRequest(jsonStr)` already exposes stateless `validate_score`, `dispatch_commands`, `lint_score`, and `compile_playback`.
   - *Decision:* Add a dedicated stateless `WasmMcpClient` in `web/src/core-client/` calling `globalThis.__jiwaMcp.handleMcpRequest` so Paste & Apply validation, Ghost-Note Diff proposed-score synthesis, and Proposed `PlaybackPlan` compilation never touch `__jiwaCore` until explicit Accept/Apply.
4. **Atomic Undoable Commit (Command Array vs. Full Score JSON):**
   - *Empirical finding:* `web/src/contracts/commands.ts:131` already supports `{ type: "BatchCommand", commands, label? }`. Dispatching agent commands sequentially would fragment Undo into N steps; mutating before full validation would risk partial corruption.
   - *Decision:* Validate the entire proposal statelessly via MCP first. On `[data-testid="ghost-diff-accept-btn"]` (or direct Apply), commit Command arrays as one `BatchCommand` via `coreCmd.dispatch` and full Score JSON via `corePersist.loadJson`, preserving single-step Undo.
5. **Chrome Detox Header Budget (`<= 40px`, `<= 6` Controls) & Rehearse 0-Node Airgap (`chromeHeaderView.ts`, `ac06-chrome-detox-focus.spec.ts`):**
   - *Empirical finding:* `ChromeHeaderView` already has `6` `.jiwa-header-control` groups; adding a 7th group breaks `ac06-chrome-detox-focus.spec.ts`. Group 5 (`paletteGroup`) currently hosts `Cmd+K` and `Timbre`.
   - *Decision:* Mount `[data-testid="agent-bridge-btn"]` inside existing Group 5 (`paletteGroup`, keeping `.jiwa-header-control` count at `6` and height `<= 40px`) and add a `Cmd+K` entry in `CommandPaletteView`. In Rehearse posture, hide `[data-testid="agent-bridge-btn"]`, auto-dismiss modal/ghost-diff/bar-review UI, restore the Original playback plan if auditioning Proposed, and emit `0` visible agent/diff/bar-review DOM or SVG nodes.
6. **Offline Harness & Static Secret/URL Guard (`offlineHarness.ts`, `goal-agent-mcp-oracle.sh:258`):**
   - *Empirical finding:* `offlineHarness.ts` fails E2E on any non-localhost request, and `goal-agent-mcp-oracle.sh` fails if any non-test file in `web/src` contains credential prefixes (`sk-proj-`, `AIzaSy`, `AKIA`) or hardcoded external cloud URLs.
   - *Decision:* Keep BYOK Compose strictly opt-in on explicit user submit with user-entered provider base URL / API key stored only in browser memory/optional storage (zero network traffic during boot, editing, modal open, Copy Prompt, Paste & Apply, Ghost-Diff, or E2E), and forbid literal example secret prefixes anywhere in `web/src/**` (including input placeholders and comments).
7. **SVG Overlay `pointer-events: none` vs. Interactive Badges & Audition Bar (`svgOverlayRenderer.ts:62`):**
   - *Empirical finding:* `.jiwa-overlay` SVG sets `pointer-events: none` so clicks hit Verovio notes underneath.
   - *Decision:* Render translucent Ghost-Note Diff shapes inside the non-interactive `.jiwa-overlay` SVG layer using `RenderedScore` measure/event bounding boxes, while rendering interactive `[data-testid="bar-review-badge"]` triggers, the crop comparison popover, and the Ghost-Diff floating A/B Audition + Accept/Reject bar as pointer-enabled HTML overlay controls anchored to the sheet viewport.
8. **Deterministic Offline E2E Coverage of Coupled Checks 6 & 7 (`goal-agent-mcp-oracle.sh:238-286`):**
   - *Empirical finding:* Both Check 6 and Check 7 scan `web/src` for all 7 required `data-testid`s and execute `web/e2e/agent-byo-and-review.spec.ts` offline.
   - *Decision:* Exercise real user entry points (Demo / SATB preset) in `web/e2e/agent-byo-and-review.spec.ts` under `bootSatbEditorOffline` to verify header detox (`<= 40px`, `<= 6` controls), Copy Prompt Packet, fail-closed invalid reply + valid Command-array Ghost-Note Diff preview, A/B Audition toggle + undoable Accept + Undo, Bar-Review overlay port injection (`data:image/svg+xml` crop URI -> `[data-testid="bar-review-badge"]` + crop popover), and Rehearse posture `0`-node airgap.

### Explicit In-Scope vs. Out-of-Scope Boundaries
- **In Scope:**
  - `web/src/contracts/**`: Provider-agnostic DTOs for `AgentPromptPacket`, `AgentProposal`, `GhostDiffModel`, `BarReviewItem`, `ByokProviderConfig`, and Open Extension Port types.
  - `web/src/core-client/**`: Stateless `WasmMcpClient` wrapping `globalThis.__jiwaMcp.handleMcpRequest` (with clean disposal & bounded error handling).
  - `web/src/editor/domain/**`: Pure domain policies (`agentBridgePolicy.ts`, `ghostDiffPolicy.ts`, `barReviewPolicy.ts`), `export type` ports (`AgentBridgePort`, `BarReviewOverlayPort`) in `ports.ts`, `OverlayProjector` ghost-diff projection, and thin `editorSession.ts` wiring (`<= 500 LOC`).
  - `web/src/editor/adapters/**`, `web/src/styles/editor.css`, `web/src/main.ts`: `ChromeHeaderView` Group 5 `[data-testid="agent-bridge-btn"]`, `CommandPaletteView` entry, BYO-Agent/BYOK Compose modal, Ghost-Note Diff SVG + A/B Audition floating bar, Bar-Level Review badges + crop popover, and Rehearse posture airgap.
  - `web/src/editor/__tests__/**` & `web/e2e/agent-byo-and-review.spec.ts`: Comprehensive unit tests (including `domainPurity.test.ts` and `valueObjects.test.ts`) and offline Playwright E2E spec.
- **Explicitly Out of Scope (Non-Goals / Forbidden):**
  - Any edits to `pkg/core/**`, `pkg/mcp/**`, `cmd/**`, `go.mod`, `go.sum`, `scripts/goal-agent-mcp-oracle.sh`, `scripts/goal-verify.sh`, `testdata/corpus/**`, or `docs/ontology.cue`.
  - Any backend server proxy, hosted API keys, hardcoded commercial provider URLs, or telemetry/network calls during boot, editing, or E2E.
  - *Notasi angka* or custom Western staff-engraving engine changes (Verovio `Engraver` port remains untouched).

---

## Nominated Research Council Experts

```yaml
nominated_personas:
  - editor-domain-and-isp-architect       # Pure TS domain policies (agentBridgePolicy, ghostDiffPolicy, barReviewPolicy), <=500 LOC editorSession.ts ratchet, exact 15-interface ISP preservation in ports.ts, stateless WasmMcpClient contract
  - ghost-diff-and-audio-ab-specialist    # Translucent SVG ghost-note diff projection over RenderedScore geometry, stateless Proposed PlaybackPlan compilation, clean Original/Proposed A/B audio hot-swap & single-step BatchCommand undoable commit
  - byo-agent-security-and-overlay-ux     # Arrange-only Chrome Detox header Group 5 + Cmd+K UX, fail-closed JSON validation & copyable errors, browser-local BYOK zero-leak security, Bar-Review crop overlay slot, and Rehearse 0-node airgap + offline Playwright E2E
```
