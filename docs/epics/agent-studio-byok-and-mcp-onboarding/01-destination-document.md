# 01. Destination Document — `agent-studio-byok-and-mcp-onboarding`

> **Epic:** `agent-studio-byok-and-mcp-onboarding` (`jiwa` — Goal `arrange-studio-ergonomics-and-mcp-onboarding`, `.bizwf/goals/arrange-studio-ergonomics-and-mcp-onboarding/charter.md`, Vertical Epic 3 of 4)  
> **Workflow Track:** `--type fast` (tightly scoped 5-file frontend adapter, CSS token styling, and unit-test slice; zero Go core or `web/src/editor/domain/` mutations)  
> **Classification:** `dev_needed: true` | `fe_needed: true` | `state_diagram_needed: false`

- **Goal:** `arrange-studio-ergonomics-and-mcp-onboarding` (`.bizwf/goals/arrange-studio-ergonomics-and-mcp-onboarding/charter.md`)
- **Rationale:** Removes the legacy copy-paste prompt UI and ships the 2-tab Agent Studio (BYOK presets + guided MCP onboarding tutorial with live WASM `tools/list` self-test) in 5 tightly scoped files, turning `check:agent-studio-no-copy-prompt-and-mcp-tutorial` green (`5/8 = 62.5%`) and leaving the final epic slot exclusively for the Playwright E2E suite (`web/e2e/arrange-ergonomics-and-mcp.spec.ts`) and any real-browser layout polish.

## Target Paths

- `web/src/editor/adapters/agentBridgeModalView.ts`
- `web/src/editor/adapters/editorShell.ts`
- `web/src/styles/editor.css`
- `web/src/editor/adapters/__tests__/agentBridgeUi.test.ts`
- `web/src/editor/__tests__/editorShell.test.ts`
- `docs/epics/agent-studio-byok-and-mcp-onboarding/**`

## Verification Criteria

- `web/src/editor/adapters/agentBridgeModalView.ts` contains zero occurrences of `agent-copy-prompt-btn`, `agent-prompt-preview`, or `agent-reply-input`.
- `AgentBridgeModalView` renders a 2-tab Studio with Tab 1 `AI Compose (BYOK)` (`data-testid="agent-tab-byok"`, default) featuring natural-language instruction input, 3 one-click musical starter chips (`"Split Soprano into S1/S2 divisi"`, `"Fix choral lint warnings"`, `"Transpose down a major second"`), smart provider presets (`Gemini`, `OpenAI`, `Anthropic`, `Custom`) auto-filling protocol, default endpoint URL, and recommended model while preserving browser-local `ByokKeyVault`, and `Compose & Preview Diff` feeding Ghost-Note A/B audition.
- `AgentBridgeModalView` renders Tab 2 `Connect Agent (MCP)` (`data-testid="agent-tab-mcp"`) with client tabs (`agent-mcp-client-antigravity`, `agent-mcp-client-claude`, `agent-mcp-client-cursor`), one-line `curl` install command referencing `scripts/install-jiwa-cli.sh` with 1-click Copy, collapsible manual JSON config snippet showing exact client config paths (`~/.gemini/config/mcp_config.json`, `claude_desktop_config.json`, `~/.cursor/mcp.json`), live in-browser MCP self-test button (`agent-mcp-selftest-btn`) calling `globalThis.__jiwaMcp.handleMcpRequest` with `tools/list` to display all 7 ready tools (with graceful fallback when unavailable), and a copyable first-prompt walkthrough referencing `#s=1...` rehearsal links.
- `web/src/styles/editor.css` styles the 2-tab Agent Studio modal using `var(--space-*)`, `var(--radius-*)`, and `var(--text-*)` tokens with zero external CDN URLs, and `web/src/editor/domain/ports.ts` remains untouched (15 `export interface` blocks preserved).
- `npm --prefix web run typecheck`, `npm --prefix web run test`, and `npm --prefix web run build` pass cleanly, and `./scripts/goal-arrange-ergonomics-oracle.sh` passes `check:agent-studio-no-copy-prompt-and-mcp-tutorial` and `check:web-typecheck-and-unit-tests` (`5/8` checks passing, with only the 3 Playwright E2E checks remaining).

## Charter Path Guardrails (Hard Proof Gate)

- **Allowed Paths:** `pkg/core/score/**`, `cmd/**`, `web/src/**`, `web/e2e/**`, `docs/epics/**`
- **Forbidden Paths:** `scripts/goal-arrange-ergonomics-oracle.sh`, `scripts/install-jiwa-cli.sh`, `scripts/goal-verify.sh`, `testdata/corpus/**`, `docs/ontology.cue`
- **Protected Paths:** `.bizwf/goals/**`, `docs/ontology.cue`, `.github/workflows/**`, `Makefile`, `go.mod`, `go.sum`, `scripts/goal-arrange-ergonomics-oracle.sh`, `scripts/goal-verify.sh`
- Any file outside Allowed Paths or matching Forbidden/Protected Paths fails post-epic proof verification.

---

# 01. Destination Document (Fast Track)

## Essential Problem & Outcome

### The Problem
Epics 1 and 2 shipped adjacent divisi insertion in Go core (`InsertAfterPartID`), the 4px spacing/layout token system, the collapsible Arrange Left Dock, and the unified Right Tabbed Inspector, bringing `./scripts/goal-arrange-ergonomics-oracle.sh` to `4/8` (`50.0%`). However, `web/src/editor/adapters/agentBridgeModalView.ts` still presents the legacy copy-paste prompt workflow:
1. **Clumsy Copy-Paste Prompt UX:** Arrangers are greeted by `Copy Prompt`, a collapsible raw `Prompt preview` textarea, and a raw `Assistant Reply JSON` textarea (`agent-copy-prompt-btn`, `agent-prompt-preview`, `agent-reply-input`), while browser-local BYOK is buried inside a collapsed `<details>` drawer with empty endpoint URL and model inputs.
2. **Zero In-App MCP Onboarding:** Although `jiwa-cli mcp`, `scripts/install-jiwa-cli.sh --configure-mcp <client>`, and `globalThis.__jiwaMcp.handleMcpRequest` (7 stateless tools) are already shipped, users have no in-app tutorial to install the CLI, configure Antigravity/Claude/Cursor, verify the live browser MCP engine, or copy a first rehearsal-link prompt.

### Target Outcome & Measurable Exit Criteria
Replace the legacy copy-paste prompt UI in `AgentBridgeModalView` with a token-styled **2-Tab Agent Studio** (`AI Compose (BYOK)` + `Connect Agent (MCP)`) wired cleanly into `EditorShell` and covered by updated Vitest suites, advancing `./scripts/goal-arrange-ergonomics-oracle.sh` from **`4/8` (`50.0%`) to `5/8` (`62.5%`)** with zero backend infrastructure and zero modifications to Go core or `web/src/editor/domain/`.

- **Measurable Exit Criteria:**
  1. **Zero Legacy Copy-Paste Prompt UI (`check:agent-studio-no-copy-prompt-and-mcp-tutorial`):**
     - `web/src/editor/adapters/agentBridgeModalView.ts` contains **zero** occurrences of `agent-copy-prompt-btn`, `agent-prompt-preview`, `agent-reply-input`, or `agent-apply-btn` (including in comments or dead methods).
  2. **Tab 1 — `AI Compose (BYOK)` (`[data-testid="agent-tab-byok"]`, default active tab):**
     - Natural-language instruction input (`[data-testid="agent-instruction-input"]`) synced to `EditorSnapshot.agentInstruction`.
     - **3 one-click musical starter chips** populating the instruction input and dispatching `UpdateAgentInstruction`:
       - `"Split Soprano into S1/S2 divisi"`
       - `"Fix choral lint warnings"`
       - `"Transpose down a major second"`
     - **Smart provider preset selector** (`Gemini`, `OpenAI`, `Anthropic`, `Custom`) that auto-populates `protocol`, default `endpointUrl`, and recommended `model` in `ByokKeyVault` (while preserving volatile `"memory"` default storage, opt-in `session`/`local` persistence, `Clear Key`, and zero secret leakage):
       - `Gemini`: `protocol: "gemini"`, concrete HTTPS `generateContent` endpoint URL matching `ByokWireCodec`, model `"gemini-2.5-flash"`.
       - `OpenAI`: `protocol: "openai-compatible"`, `"https://api.openai.com/v1/chat/completions"`, model `"gpt-4o-mini"`.
       - `Anthropic`: `protocol: "anthropic"`, `"https://api.anthropic.com/v1/messages"`, model `"claude-sonnet-4-20250514"`.
       - `Custom`: `protocol: "openai-compatible"`, editable custom endpoint URL and model (supports `http://localhost:...` loopback endpoints without API key).
     - **`Compose & Preview Diff`** button (`[data-testid="agent-byok-send-btn"]`) dispatching `RequestByokCompose`, preserving structured `role="alert"` validation errors (`[data-testid="agent-validation-error"]`) with `Copy Error`, and feeding validated proposals into the existing Ghost-Note Diff A/B audition bar.
  3. **Tab 2 — `Connect Agent (MCP)` (`[data-testid="agent-tab-mcp"]`):**
     - Accessible tablist with 3 client tabs:
       - Antigravity (`[data-testid="agent-mcp-client-antigravity"]`) -> `--configure-mcp antigravity`, config path `~/.gemini/config/mcp_config.json`.
       - Claude (`[data-testid="agent-mcp-client-claude"]`) -> `--configure-mcp claude`, config path `claude_desktop_config.json` (macOS `~/Library/Application Support/Claude/claude_desktop_config.json`, Linux `~/.config/Claude/claude_desktop_config.json`).
       - Cursor (`[data-testid="agent-mcp-client-cursor"]`) -> `--configure-mcp cursor`, config path `~/.cursor/mcp.json`.
     - **Step 1 — One-line install + config command:** `curl -fsSL https://raw.githubusercontent.com/edCariadhy/jiwa/main/scripts/install-jiwa-cli.sh | sh -s -- --configure-mcp <client>` with 1-click Copy, plus a collapsible `<details>` manual JSON config snippet (`mcpServers.jiwa = { command: "~/.local/bin/jiwa-cli", args: ["mcp"] }`) displaying the exact client config path and a Copy JSON button.
     - **Step 2 — Live In-Browser MCP Self-Test (`[data-testid="agent-mcp-selftest-btn"]`):** Invokes `globalThis.__jiwaMcp.handleMcpRequest('{"jsonrpc":"2.0","id":1,"method":"tools/list","params":{}}')` synchronously inside `try/catch`, parses `result.tools`, and displays all 7 ready tools (`validate_score`, `lint_score`, `dispatch_commands`, `compile_playback`, `encode_rehearsal_link`, `import_musicxml`, `export_musicxml`) in a clear status list — or renders a graceful non-throwing fallback message when `__jiwaMcp` is absent or returns a malformed/error payload.
     - **Step 3 — Copyable first-prompt walkthrough:** Starter prompt showing how an external MCP agent arranges/validates a score and returns a clickable `#s=1...` rehearsal link, with 1-click Copy.
  4. **Tokenized Styling & Zero External CDNs (`web/src/styles/editor.css`):**
     - Style the 2-tab Agent Studio modal (tabs, starter chips, preset controls, code blocks, self-test tool pills, copy rows) using `var(--space-*)`, `var(--radius-*)`, `var(--text-*)`, and semantic surface/border tokens from `web/src/styles/tokens.css`, with zero external CDN URLs.
  5. **Unit Test, Typecheck, Build & Oracle Gate (`check:web-typecheck-and-unit-tests`):**
     - `npm --prefix web run typecheck`, `npm --prefix web run test`, and `npm --prefix web run build` pass cleanly (preserving `ports.ts` exact 15 `export interface` blocks and `domainPurity.test.ts` `<= 500 LOC`).
     - `./scripts/goal-arrange-ergonomics-oracle.sh` passes `5/8` checks (`62.5%`).

---

## Falsification & Scope (`dev_needed`)

### Classification Rationale
- **`--type fast`**: Bounded 5-file frontend slice (`agentBridgeModalView.ts`, `editorShell.ts`, `editor.css`, `agentBridgeUi.test.ts`, `editorShell.test.ts`) with zero Go core, WASM binary, or `web/src/editor/domain/` edits.
- **`dev_needed: true` | `fe_needed: true`**: Redesigns interactive DOM adapter UI, CSS styling, and Vitest coverage.
- **`state_diagram_needed: false`**: Deliberate opt-out to avoid diagram theater. All async lifecycles (modal open/close, BYOK request/abort/error, Ghost-Note Diff A/B audition, Rehearse airgap) are already implemented and unchanged in `EditorSession` and `GhostAuditionCoordinator`; this epic only updates view presentation, local tab/client selection state, and a synchronous in-browser `tools/list` self-test.

### Anti-Agreement Challenges & Zero-Code Falsification Findings
A zero-code audit of `web/src/editor/adapters/{agentBridgeModalView,byokComposeAdapter,editorShell}.ts`, `web/src/editor/domain/agentBridgePolicy.ts`, `web/src/styles/{tokens,editor}.css`, `web/src/editor/adapters/__tests__/agentBridgeUi.test.ts`, `web/src/editor/__tests__/editorShell.test.ts`, `pkg/mcp/router.go`, `scripts/install-jiwa-cli.sh`, and `scripts/goal-arrange-ergonomics-oracle.sh` surfaced **six concrete engineering traps**:

1. **Gemini `ByokWireCodec` Does Not Interpolate Model Into Endpoint URL (`web/src/editor/adapters/byokComposeAdapter.ts:62-93`):**
   - *Empirical finding:* `ByokWireCodec.buildRequest` posts directly to `config.endpointUrl` without substituting `{model}`, while also requiring `config.model.trim().length > 0` and attaching `x-goog-api-key` as a header (never a query param).
   - *Decision:* Make the `Gemini` preset auto-populate both a concrete model-bearing HTTPS endpoint (`https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent`) and `model: "gemini-2.5-flash"` so clicking `Compose & Preview Diff` works out-of-the-box once an API key is supplied. Keep zero network calls on boot, modal open, preset selection, or MCP self-test.
2. **`EditorShell` Calls Legacy `agentModal.showCopyOutcome(...)` (`web/src/editor/adapters/editorShell.ts:804, 954-964`):**
   - *Empirical finding:* `EditorShell` currently invokes `this.agentModal.showCopyOutcome(ok, text)` from `CopyAgentPrompt` and `copyPromptWithFallback`, and passes `{ dispatch, onByokSend, onCopyError }` into `new AgentBridgeModalView(...)`.
   - *Decision:* Remove `showCopyOutcome` and `copyPromptWithFallback` when stripping the legacy copy-paste UI, route `CopyAgentPrompt` through `copyTextSafely` (keeping `EditorSession` untouched), and pass `onCopyText: (text, label) => this.copyTextSafely(text, `${label} copied.`)` into `AgentBridgeModalView` so all MCP tab Copy buttons reuse the injected `BrowserFilePort.copyToClipboard` with polite announcements and zero unhandled rejections.
3. **Existing Unit Tests Query Removed Legacy TestIDs (`agentBridgeUi.test.ts:364-376`, `editorShell.test.ts:545-556`):**
   - *Empirical finding:* Both `agentBridgeUi.test.ts` and `editorShell.test.ts` query `[data-testid="agent-reply-input"]`, `[data-testid="agent-apply-btn"]`, and `[data-testid="agent-prompt-preview"]` and call `modal.showCopyOutcome(...)`. Meanwhile, `editorShell.test.ts:575-605` tests Ghost-Diff A/B audition via direct `shell.dispatch({ type: "SubmitAgentReply", ... })` (which remains valid in `AgentBridgePolicy`).
   - *Decision:* Update `agentBridgeUi.test.ts` to test the 2-tab Studio (starter chips, all 4 BYOK presets, `ByokKeyVault` memory default + `clearKey`, Copy Error, all 3 MCP client tabs + install/config snippets, live `__jiwaMcp.handleMcpRequest` `tools/list` self-test + unavailable fallback, and zero legacy testids). Update `editorShell.test.ts:535-566` to test `AgentModal` shortcut isolation, BYOK validation error, and `Escape` canvas focus restoration via `[data-testid="agent-instruction-input"]` and `[data-testid="agent-byok-send-btn"]`, leaving the domain-level Ghost-Diff tests intact.
4. **Live WASM MCP Self-Test Response Shape & Defensive Fallback (`pkg/mcp/router.go:130-131`):**
   - *Empirical finding:* `globalThis.__jiwaMcp.handleMcpRequest('{"jsonrpc":"2.0","id":1,"method":"tools/list","params":{}}')` returns `{"jsonrpc":"2.0","id":1,"result":{"tools":[{"name":"...","description":"..."},...]}}` with 7 tools. In jsdom unit tests or before WASM finishes booting, `globalThis.__jiwaMcp` may be undefined or throw.
   - *Decision:* Guard `globalThis.__jiwaMcp?.handleMcpRequest` with runtime type checks + `try/catch`, extract `result.tools` defensively using DOM `textContent` (zero `innerHTML` XSS risk), display all 7 tool names with a ready badge on success, and show an informative fallback message on error or absence.
5. **Exact Config Path Parity With `scripts/install-jiwa-cli.sh` (`scripts/install-jiwa-cli.sh:44-57`):**
   - *Empirical finding:* `install-jiwa-cli.sh` maps `antigravity` -> `~/.gemini/config/mcp_config.json`, `cursor` -> `~/.cursor/mcp.json`, and `claude` -> `~/Library/Application Support/Claude/claude_desktop_config.json` (macOS) / `~/.config/Claude/claude_desktop_config.json` (Linux), writing `mcpServers.jiwa = { "command": "~/.local/bin/jiwa-cli", "args": ["mcp"] }`.
   - *Decision:* Mirror these exact paths, flags (`--configure-mcp antigravity|claude|cursor`), and JSON structure verbatim in Tab 2 so manual and scripted setups never diverge.
6. **Legacy E2E Spec (`web/e2e/agent-byo-and-review.spec.ts`) Scope Boundary:**
   - *Empirical finding:* `web/e2e/agent-byo-and-review.spec.ts` (from the prior goal) still references `agent-copy-prompt-btn` / `agent-reply-input`, whereas this goal's oracle runs Vitest unit tests in Check 5 and `web/e2e/arrange-ergonomics-and-mcp.spec.ts` in Checks 6–8 (Epic 4 of 4).
   - *Decision:* Keep Epic 3 strictly within its 5 target files; do not touch `web/e2e/**` here (Epic 4 owns the new Playwright E2E suite).

### Explicit In-Scope vs. Out-of-Scope Boundaries
- **In Scope:**
  - `web/src/editor/adapters/agentBridgeModalView.ts`: Remove legacy copy-paste UI; implement 2-tab Agent Studio (`AI Compose (BYOK)` with starter chips + smart provider presets + `ByokKeyVault`, and `Connect Agent (MCP)` with Antigravity/Claude/Cursor tabs, 1-line `install-jiwa-cli.sh` command + collapsible JSON config, live WASM `tools/list` self-test, and `#s=1...` first-prompt walkthrough).
  - `web/src/editor/adapters/editorShell.ts`: Wire `onCopyText` callback into `AgentBridgeModalView` and remove legacy `showCopyOutcome` / `copyPromptWithFallback` calls.
  - `web/src/styles/editor.css`: Token-based styling (`var(--space-*)`, `var(--radius-*)`, `var(--text-*)`) for the 2-tab Agent Studio modal with zero external CDN URLs.
  - `web/src/editor/adapters/__tests__/agentBridgeUi.test.ts` & `web/src/editor/__tests__/editorShell.test.ts`: Update and expand unit tests for the 2-tab Studio, presets, MCP onboarding tabs, live self-test + fallback, shortcut isolation, and Rehearse airgap.
- **Explicitly Out of Scope (Non-Goals / Deferred to Epic 4):**
  - `web/e2e/arrange-ergonomics-and-mcp.spec.ts` (Epic 4 of 4) and legacy `web/e2e/agent-byo-and-review.spec.ts`.
  - Any edits to `pkg/core/**`, `cmd/**`, `web/src/editor/domain/**` (including `ports.ts`, `editorSession.ts`, `agentBridgePolicy.ts`), `web/src/styles/tokens.css`, or any Forbidden/Protected paths.

---

## Acceptance & Verification

1. **Gate 1 — Legacy UI Removal & 2-Tab Studio Contract Check:**
   - Verify `web/src/editor/adapters/agentBridgeModalView.ts` has `0` occurrences of `agent-copy-prompt-btn`, `agent-prompt-preview`, and `agent-reply-input`, and exposes `agent-tab-byok`, `agent-tab-mcp`, `agent-mcp-client-antigravity`, `agent-mcp-client-claude`, `agent-mcp-client-cursor`, `agent-mcp-selftest-btn`, and `install-jiwa-cli.sh`.
2. **Gate 2 — Web Typecheck, Unit Tests & Production Build:**
   - `npm --prefix web run typecheck && npm --prefix web run test && npm --prefix web run build` passes cleanly, including `domainPurity.test.ts`, `valueObjects.test.ts` (15 `export interface` blocks), `agentBridgeUi.test.ts`, and `editorShell.test.ts`.
3. **Gate 3 — Frozen Goal Oracle Gate:**
   - `./scripts/goal-arrange-ergonomics-oracle.sh` passes `5/8` checks (`BIZWF_ORACLE_METRIC=62.5`), turning `check:agent-studio-no-copy-prompt-and-mcp-tutorial` green alongside the 4 already-passing checks, with zero diffs outside Allowed Paths.

---

## Nominated Research Council Experts

```yaml
nominated_personas:
  - byok-security-and-adapter-architect  # Verifies ByokKeyVault volatile-memory default, Gemini/OpenAI/Anthropic/Custom preset alignment with ByokWireCodec, zero secret/network leakage on idle, EditorShell clipboard wiring, and untouched ports.ts/domainPurity invariants
  - mcp-onboarding-and-token-ux          # Verifies 2-tab Agent Studio accessibility (tablist/tabpanel, Escape focus restore), exact install-jiwa-cli.sh & client config path parity, defensive globalThis.__jiwaMcp tools/list self-test, and var(--space-*) tokenized CSS styling
```
