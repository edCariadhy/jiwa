# 05b. Implementation Task DAG — `core` (`agent-studio-byok-and-mcp-onboarding`)

> **Epic:** `agent-studio-byok-and-mcp-onboarding` (`jiwa` — Goal `arrange-studio-ergonomics-and-mcp-onboarding`, Vertical Epic 3 of 4, `--type fast`)  
> **Bounded Domain:** `core`  
> **Specifications:** [01-destination-document.md](../../01-destination-document.md) | [docs/ontology.cue](../../../../ontology.cue) | [AGENTS.md](../../../../../AGENTS.md)  
> **Exclusive Write Scope (5 files):** `web/src/editor/adapters/agentBridgeModalView.ts`, `web/src/editor/adapters/editorShell.ts`, `web/src/styles/editor.css`, `web/src/editor/adapters/__tests__/agentBridgeUi.test.ts`, `web/src/editor/__tests__/editorShell.test.ts`  
> **Zero-Touch Out-of-Scope & Protected Paths:** `pkg/**`, `cmd/**`, `web/src/contracts/**`, `web/src/core-client/**`, `web/src/engraver/**`, `web/src/playback/**`, `web/src/editor/domain/**` (including `ports.ts`, `editorSession.ts`, `agentBridgePolicy.ts`, `actions.ts`, `effects.ts`), `web/src/editor/adapters/byokComposeAdapter.ts`, `web/src/styles/tokens.css`, `web/e2e/**`, `docs/ontology.cue`, `testdata/corpus/**`, `scripts/goal-arrange-ergonomics-oracle.sh`, `scripts/install-jiwa-cli.sh`, `scripts/goal-verify.sh`, `.bizwf/goals/**`, `.github/workflows/**`, `Makefile`, `go.mod`, `go.sum`

---

## 1. Execution Order & Dependency DAG Summary

| Task ID | Title | `deps` | Key Deliverables |
| :--- | :--- | :--- | :--- |
| **`AGS-01`** | 2-Tab Agent Studio Modal (`AI Compose (BYOK)` + `Connect Agent (MCP)`) & Legacy Copy-Paste UI Removal | `[]` | Remove `agent-copy-prompt-btn`, `agent-prompt-preview`, `agent-reply-input`, `agent-apply-btn`, `showCopyOutcome`; ship accessible 2-tab Studio with 3 musical starter chips, 4 BYOK presets, `ByokKeyVault` memory default, 3 MCP client tabs (`antigravity`/`claude`/`cursor`), `install-jiwa-cli.sh` command + manual JSON config, live defensive `globalThis.__jiwaMcp` `tools/list` self-test, and `#s=1...` first-prompt walkthrough in `agentBridgeModalView.ts` (`<= 500` LOC) |
| **`AGS-02`** | `EditorShell` Agent Studio Clipboard Wiring & Legacy Copy-Fallback Removal | `["AGS-01"]` | Pass `onCopyText` into `AgentBridgeModalView`, remove deleted `showCopyOutcome` / `copyPromptWithFallback` calls, keep `CopyAgentPrompt` routed safely through `copyTextSafely` with zero `web/src/editor/domain/**` edits |
| **`AGS-03`** | Tokenized 2-Tab Agent Studio CSS Styling (`web/src/styles/editor.css`) | `["AGS-01"]` | Replace legacy `.jiwa-agent-*` rules with `var(--space-*)`, `var(--radius-*)`, `var(--text-*)` tokenized styles for Studio tabs, starter chips, BYOK grid, MCP step cards, code rows, and self-test tool pills; zero external CDN URLs |
| **`AGS-04`** | Unit & Integration Tests for 2-Tab Agent Studio, BYOK Presets, Live MCP Self-Test & Shell Isolation | `["AGS-02", "AGS-03"]` | Update & expand `agentBridgeUi.test.ts` and `editorShell.test.ts` for zero legacy testids, starter chips, all 4 BYOK presets, `ByokKeyVault` redaction/clear, 3 MCP client tabs + exact config paths, live `__jiwaMcp` 7-tool self-test + XSS safety + unavailable fallback, shortcut isolation, `Escape` focus restore, and Rehearse 0-node airgap |
| **`AGS-05`** | Full Verification, Scope Guardrail, Ontology & Frozen Goal Oracle Gate (`5/8 = 62.5%`) | `["AGS-04"]` | Verify Gate 1 (zero legacy identifiers + required 2-tab Studio markers), Gate 2 (`typecheck` + `test` + `build` + `<= 500` LOC + `ports.ts` 15-interface invariant), `bizwf ontology check`, strict 5-file diff guardrail, and `./scripts/goal-arrange-ergonomics-oracle.sh` (`5/8 = 62.5%`) |

---

## 2. Shared Architectural & Craft Guardrails (`AGENTS.md`, `docs/ontology.cue`, `coding-ontology/v1`)

1. **Zero Legacy Copy-Paste Identifiers (Hard Oracle Gate):** `web/src/editor/adapters/agentBridgeModalView.ts` MUST contain **zero** occurrences of `agent-copy-prompt-btn`, `agent-prompt-preview`, `agent-reply-input`, or `agent-apply-btn` anywhere in the file (code, testids, or comments). Name new MCP copy buttons distinctively (e.g. `agent-mcp-copy-install-btn`, `agent-mcp-copy-config-btn`, `agent-mcp-copy-starter-btn`) so no substring collides with forbidden legacy IDs.
2. **ISP, File-Size & Behavioral Richness (`coding-ontology/v1`):**
   - `AgentModalCallbacks` MUST stay `<= 4` callbacks (`dispatch`, `onByokSend`, `onCopyError`, `onCopyText`).
   - Keep `web/src/editor/adapters/agentBridgeModalView.ts` strictly `<= 500` LOC, individual functions/methods `<= 50` LOC, nesting `<= 3`, and flat early-return guard clauses.
   - Keep behavioral Value Objects (`AgentModalViewModel`, `ByokKeyVault`, `McpOnboardingGuide`) rich and encapsulated; do not emit anemic 0-method data bags or leak DOM references into `web/src/editor/domain/`.
3. **BYOK Security & `ByokWireCodec` Alignment:**
   - `ByokKeyVault` MUST default strictly to `storageMode: "memory"` (zero `localStorage` / `sessionStorage` writes until opt-in), `clearKey()` MUST wipe memory and both web storages, and `toSanitizedSummary()` MUST redact secrets.
   - `ByokWireCodec.buildRequest` posts verbatim to `config.endpointUrl` (without `{model}` interpolation) and attaches `x-goog-api-key` as a header for Gemini; therefore the `Gemini` preset MUST populate concrete endpoint `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent` and `model: "gemini-2.5-flash"`.
   - Zero network `fetch` calls may fire on modal construction, `render()`, tab switching, preset selection, or MCP self-test.
4. **Defensive DOM & XSS Hygiene:**
   - Render all MCP self-test tool names, descriptions, errors, and snippets strictly with `textContent` (never `innerHTML`).
   - Guard `globalThis.__jiwaMcp?.handleMcpRequest` with runtime type checks + `try/catch` so missing/throwing/malformed globals degrade gracefully with zero uncaught exceptions.
5. **Exact Parity With `scripts/install-jiwa-cli.sh` & Frozen Contracts:**
   - Mirror `scripts/install-jiwa-cli.sh` client flags (`--configure-mcp antigravity|claude|cursor`), config paths (`~/.gemini/config/mcp_config.json`, `~/Library/Application Support/Claude/claude_desktop_config.json` / `~/.config/Claude/claude_desktop_config.json`, `~/.cursor/mcp.json`), and `mcpServers.jiwa = { "command": "~/.local/bin/jiwa-cli", "args": ["mcp"] }` verbatim.
   - Keep `web/src/editor/domain/ports.ts` completely untouched (preserving exact `15` `export interface` blocks checked by `valueObjects.test.ts`).

---

## 3. Detailed Task Specifications

### `AGS-01` — 2-Tab Agent Studio Modal (`AI Compose (BYOK)` + `Connect Agent (MCP)`) & Legacy Copy-Paste UI Removal
- **`deps`:** `[]`
- **`blast_radius`:**
  - `web/src/editor/adapters/agentBridgeModalView.ts` *(modify — keep strictly `<= 500` LOC, zero occurrences of legacy copy-paste IDs)*
- **Implementation Requirements:**
  - **Clean Up Legacy Code & Imports:**
    - Remove the unused `AgentPromptPacketBuilder` import (keep `AgentBridgePolicy` for `formatCopyableError`).
    - Delete all legacy copy-paste elements, fields, and methods: `copyBtn`, `previewDetails`, `previewTextarea`, `replyInput`, `applyBtn`, `showCopyOutcome`, `populatePromptPreviewSync`, and `AgentModalViewModel.canSubmitReply`.
  - **Extend `AgentModalCallbacks` (exact 4 properties, ISP `<= 4`):**
    - `readonly dispatch: (action: EditorAction) => void;`
    - `readonly onByokSend: (config: ByokProviderConfig) => void;`
    - `readonly onCopyError: (copyableText: string) => void;`
    - `readonly onCopyText: (text: string, label: string) => void;`
  - **Provider Presets & `ByokKeyVault`:**
    - Define typed `ByokPresetId = "gemini" | "openai" | "anthropic" | "custom"` and `BYOK_PROVIDER_PRESETS` (exported for tests):
      - `gemini`: label `"Gemini"`, `protocol: "gemini"`, `endpointUrl: "https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent"`, `model: "gemini-2.5-flash"`.
      - `openai`: label `"OpenAI"`, `protocol: "openai-compatible"`, `endpointUrl: "https://api.openai.com/v1/chat/completions"`, `model: "gpt-4o-mini"`.
      - `anthropic`: label `"Anthropic"`, `protocol: "anthropic"`, `endpointUrl: "https://api.anthropic.com/v1/messages"`, `model: "claude-sonnet-4-20250514"`.
      - `custom`: label `"Custom"`, `protocol: "openai-compatible"`, `endpointUrl: ""`, `model: ""`.
    - In `ByokKeyVault`:
      - Default initial config (when neither `sessionStorage` nor `localStorage` holds an opted-in entry) to the `Gemini` preset with `apiKey: ""` and `storageMode: "memory"`.
      - Add `applyPreset(presetId: ByokPresetId): ByokProviderConfig` updating `protocol`, `endpointUrl`, and `model` (preserving `apiKey` and `storageMode`, persisting only if opted in).
      - Add `resolvePresetId(): ByokPresetId` matching current `(protocol, endpointUrl, model)` against built-in presets or returning `"custom"`.
      - Preserve `readConfig()`, `updateConfig(patch)`, `clearKey()`, and `toSanitizedSummary()`.
  - **Behavioral `McpOnboardingGuide` Helper/VO:**
    - Export typed `McpClientId = "antigravity" | "claude" | "cursor"` and static catalog mirroring `scripts/install-jiwa-cli.sh`:
      - `antigravity`: label `"Antigravity"`, install command `curl -fsSL https://raw.githubusercontent.com/edCariadhy/jiwa/main/scripts/install-jiwa-cli.sh | sh -s -- --configure-mcp antigravity`, config path `~/.gemini/config/mcp_config.json`.
      - `claude`: label `"Claude"`, install command `curl -fsSL https://raw.githubusercontent.com/edCariadhy/jiwa/main/scripts/install-jiwa-cli.sh | sh -s -- --configure-mcp claude`, config path `~/Library/Application Support/Claude/claude_desktop_config.json (macOS) · ~/.config/Claude/claude_desktop_config.json (Linux)`.
      - `cursor`: label `"Cursor"`, install command `curl -fsSL https://raw.githubusercontent.com/edCariadhy/jiwa/main/scripts/install-jiwa-cli.sh | sh -s -- --configure-mcp cursor`, config path `~/.cursor/mcp.json`.
    - Shared manual JSON snippet (`JSON.stringify({ mcpServers: { jiwa: { command: "~/.local/bin/jiwa-cli", args: ["mcp"] } } }, null, 2)`).
    - Copyable first-prompt walkthrough referencing `#s=1...` rehearsal links (e.g. instructing the external MCP agent to validate/arrange an SATB score via `dispatch_commands`, check choral rules via `lint_score`, and return a clickable `#s=1...` rehearsal link via `encode_rehearsal_link`).
    - Pure defensive `runBrowserSelfTest()` method:
      - Reads `(globalThis as Record<string, unknown>).__jiwaMcp`; if missing or `typeof handleMcpRequest !== "function"`, returns `{ ok: false, message: "In-browser WASM MCP engine is not loaded yet. Wait for score boot or run jiwa-cli mcp locally." }`.
      - Calls `handleMcpRequest('{"jsonrpc":"2.0","id":1,"method":"tools/list","params":{}}')` inside `try/catch`, parses JSON safely, checks `!parsed.error`, extracts string `name` values from `parsed.result?.tools`, and returns `{ ok: true, tools }` when `tools.length > 0` or `{ ok: false, message }` otherwise.
  - **Persistent Accessible 2-Tab DOM in `AgentBridgeModalView`:**
    - Dialog root (`data-testid="agent-modal"`, `role="dialog"`, `aria-modal="true"`, `aria-label="Agent Studio"`, `hidden = true` initially).
    - Header: Title `"Agent Studio"` + Close button (`data-testid="agent-modal-close-btn"`).
    - Primary tablist (`role="tablist"`, `aria-label="Agent Studio modes"`):
      - `AI Compose (BYOK)` (`data-testid="agent-tab-byok"`, `role="tab"`, default `aria-selected="true"`).
      - `Connect Agent (MCP)` (`data-testid="agent-tab-mcp"`, `role="tab"`, `aria-selected="false"`).
    - **Tab 1 Panel (`data-testid="agent-panel-byok"`, `role="tabpanel"`):**
      - Instruction input (`data-testid="agent-instruction-input"`) dispatching `UpdateAgentInstruction`.
      - 3 one-click musical starter chips (`data-testid="agent-starter-chip-divisi"`, `agent-starter-chip-lint`, `agent-starter-chip-transpose`) with exact labels `"Split Soprano into S1/S2 divisi"`, `"Fix choral lint warnings"`, `"Transpose down a major second"`; clicking populates `instructionInput.value`, dispatches `UpdateAgentInstruction`, and focuses `instructionInput`.
      - Directly visible Browser-Local BYOK Provider form (not buried in a closed `<details>`):
        - Provider preset `<select>` (`data-testid="agent-byok-preset"` with `gemini`, `openai`, `anthropic`, `custom`) updating `vault.applyPreset(...)` and syncing `protocol`, `endpointUrl`, and `model` DOM inputs immediately.
        - `protocol` `<select>` (`data-testid="agent-byok-protocol"`), `endpointUrl` `<input type="url">` (`data-testid="agent-byok-endpoint"`), `model` `<input type="text">` (`data-testid="agent-byok-model"`), `apiKey` `<input type="password" autocomplete="off">` (`data-testid="agent-byok-key"`).
        - Storage opt-in row (`agent-byok-persist-toggle`, `agent-byok-storage-mode`, `agent-byok-clear-key-btn`) + polite status readout (`data-testid="agent-studio-status"`, `role="status"`, `aria-live="polite"`).
        - Primary CTA button **`Compose & Preview Diff`** (`data-testid="agent-byok-send-btn"`, disabled while `vm.isBusy()`) invoking `this.cb.onByokSend(this.vault.readConfig())`.
      - Structured error box (`data-testid="agent-validation-error"`, `role="alert"`) with `Copy Error` (`data-testid="agent-copy-error-btn"`).
    - **Tab 2 Panel (`data-testid="agent-panel-mcp"`, `role="tabpanel"`, `hidden = true` initially):**
      - Client tablist (`role="tablist"`, `aria-label="MCP client setup"`): `agent-mcp-client-antigravity` (default active), `agent-mcp-client-claude`, `agent-mcp-client-cursor`.
      - Step 1: One-line `curl` install command `<code data-testid="agent-mcp-install-cmd">` + Copy button (`data-testid="agent-mcp-copy-install-btn"` -> calls `cb.onCopyText(cmd, "Install command")`), plus collapsible `<details class="jiwa-agent-details">` showing exact config path (`data-testid="agent-mcp-config-path"`), manual JSON block (`data-testid="agent-mcp-config-json"`), and Copy JSON button (`data-testid="agent-mcp-copy-config-btn"` -> calls `cb.onCopyText(json, "MCP JSON config")`).
      - Step 2: Live self-test button **`Run Live MCP Self-Test`** (`data-testid="agent-mcp-selftest-btn"`), live status readout (`data-testid="agent-mcp-selftest-status"`, `role="status"`, `aria-live="polite"`), and tool list container (`data-testid="agent-mcp-selftest-tools"`) populated strictly via `document.createElement` + `textContent`.
      - Step 3: Copyable first-prompt walkthrough (`data-testid="agent-mcp-starter-prompt"`) mentioning `#s=1...` rehearsal links + Copy button (`data-testid="agent-mcp-copy-starter-btn"` -> calls `cb.onCopyText(prompt, "Starter prompt")`).
    - **`focus()` & `render(snap)`:**
      - `focus()` unhides root and focuses `instructionInput` when on BYOK tab (or active MCP client tab button when on MCP tab).
      - `render(snap)` projects `AgentModalViewModel.fromSnapshot(snap)`, toggles `root.hidden`, syncs `instructionInput` (when not focused), disables `byokSendBtn` while busy, and toggles `errorBox` cleanly.
- **`oracle`:**
  ```bash
  ! grep -nE 'agent-copy-prompt-btn|agent-prompt-preview|agent-reply-input|agent-apply-btn' web/src/editor/adapters/agentBridgeModalView.ts && \
  for marker in agent-tab-byok agent-tab-mcp agent-mcp-client-antigravity agent-mcp-client-claude agent-mcp-client-cursor agent-mcp-selftest-btn install-jiwa-cli.sh; do \
    grep -q "$marker" web/src/editor/adapters/agentBridgeModalView.ts || { echo "MISSING $marker"; exit 1; }; \
  done && \
  test "$(wc -l < web/src/editor/adapters/agentBridgeModalView.ts)" -le 500
  ```
- **`done_when`:** `agentBridgeModalView.ts` has `0` legacy copy-paste IDs, contains all 7 required 2-tab Studio/MCP markers, stays `<= 500` LOC, and satisfies all ISP/XSS/preset/vault contracts.

---

### `AGS-02` — `EditorShell` Agent Studio Clipboard Wiring & Legacy Copy-Fallback Removal
- **`deps`:** `["AGS-01"]`
- **`blast_radius`:**
  - `web/src/editor/adapters/editorShell.ts` *(modify — surgical update to `AgentBridgeModalView` construction, `CopyAgentPrompt` case, and removal of `copyPromptWithFallback`)*
- **Implementation Requirements:**
  - In `EditorShell.mount()`:
    - Pass `onCopyText: (text, label) => this.copyTextSafely(text, `${label} copied.`)` alongside `dispatch`, `onByokSend`, and `onCopyError` into `new AgentBridgeModalView({ ... })`.
  - In `EditorShell.runEffects()` (`case "CopyAgentPrompt":`):
    - Replace `this.agentModal.showCopyOutcome(true, eff.packet.text); void this.copyPromptWithFallback(eff.packet.text);` with `this.copyTextSafely(eff.packet.text, "Prompt copied.");` (preserving `EditorEffect` exhaustiveness without editing `web/src/editor/domain/effects.ts` or `agentBridgePolicy.ts`).
  - Delete the now-unused `private async copyPromptWithFallback(text: string): Promise<void>` method.
  - Keep `EditorSession`, `AgentBridgePolicy`, `GhostAuditionCoordinator`, `Rehearse` airgap teardown, and all `web/src/editor/domain/**` files completely untouched.
- **`oracle`:**
  ```bash
  ! grep -nE 'showCopyOutcome|copyPromptWithFallback' web/src/editor/adapters/editorShell.ts && \
  grep -q 'onCopyText' web/src/editor/adapters/editorShell.ts && \
  npm --prefix web run typecheck
  ```
- **`done_when`:** `editorShell.ts` compiles cleanly with `npm --prefix web run typecheck`, wires `onCopyText` into `AgentBridgeModalView`, and has zero references to `showCopyOutcome` or `copyPromptWithFallback`.

---

### `AGS-03` — Tokenized 2-Tab Agent Studio CSS Styling (`web/src/styles/editor.css`)
- **`deps`:** `["AGS-01"]`
- **`blast_radius`:**
  - `web/src/styles/editor.css` *(modify — replace legacy `.jiwa-agent-*` block around lines 895–991; zero edits to `web/src/styles/tokens.css`)*
- **Implementation Requirements:**
  - Update the `/* Agent Studio Modal */` CSS block in `web/src/styles/editor.css` to style:
    - `.jiwa-agent-modal`: `width: min(640px, calc(100vw - var(--space-6)))`, `max-height: 85vh`, `overflow-y: auto`, `display: flex`, `flex-direction: column`, `gap: var(--space-3)`.
    - Primary tablist & client tablist (`.jiwa-agent-tabs`, `.jiwa-agent-tab`, `.jiwa-agent-tab[aria-selected="true"]`, `.jiwa-agent-client-tabs`): clear active state using `var(--accent-cta)` / `var(--bg-hud)` / `var(--border-subtle)`, `border-radius: var(--radius-md)`, `padding: var(--space-1) var(--space-3)`, `min-height: var(--control-height-sm)`.
    - Tab panels (`.jiwa-agent-panel` respecting `[hidden] { display: none; }`): `display: flex`, `flex-direction: column`, `gap: var(--space-3)`.
    - Musical starter chips (`.jiwa-agent-chips`, `.jiwa-agent-chip`): wrapped pill buttons (`border-radius: var(--radius-pill)`, `padding: var(--space-1) var(--space-2)`, `font-size: var(--text-xs)`).
    - BYOK provider form grid (`.jiwa-agent-grid`, `.jiwa-agent-field`, `.jiwa-agent-input`, `.jiwa-agent-row`, `.jiwa-agent-checkbox`, `.jiwa-agent-error`): clean 2-column responsive grid collapsing cleanly on narrow viewports, using `var(--space-*)`, `var(--radius-*)`, `var(--text-*)`.
    - MCP onboarding steps (`.jiwa-agent-step`, `.jiwa-agent-step-title`, `.jiwa-agent-code-row`, `.jiwa-agent-code`, `.jiwa-agent-details`, `.jiwa-agent-tool-list`, `.jiwa-agent-tool-pill`, `.jiwa-agent-selftest-row`): legible monospace command/JSON blocks (`var(--font-mono)`, `overflow-x: auto`, `border-radius: var(--radius-md)`, `padding: var(--space-2)`) and green/accent ready tool pills.
  - Remove dead `.jiwa-agent-preview-details` and `.jiwa-agent-byok-drawer` selectors.
  - Zero external CDN URLs (`https://fonts.googleapis.com` / `fonts.gstatic.com`), preserve `>= 20` `var(--space-*)` usages across `editor.css`, and do not modify `web/src/styles/tokens.css`.
- **`oracle`:**
  ```bash
  ! grep -nE 'https?://fonts\.(googleapis|gstatic)\.com' web/src/styles/editor.css web/src/styles/tokens.css && \
  test "$(grep -oE 'var\(--space-[0-9]+\)' web/src/styles/editor.css | wc -l)" -ge 20 && \
  ! grep -nE 'jiwa-agent-preview-details|jiwa-agent-byok-drawer' web/src/styles/editor.css && \
  npm --prefix web run build
  ```
- **`done_when`:** `editor.css` styles all 2-tab Agent Studio elements using design tokens, has zero dead legacy agent selectors and zero external CDN URLs, and `npm --prefix web run build` succeeds cleanly.

---

### `AGS-04` — Unit & Integration Tests for 2-Tab Agent Studio, BYOK Presets, Live MCP Self-Test & Shell Isolation
- **`deps`:** `["AGS-02", "AGS-03"]`
- **`blast_radius`:**
  - `web/src/editor/adapters/__tests__/agentBridgeUi.test.ts` *(modify — replace legacy copy-paste modal test and add comprehensive 2-tab Studio unit tests; preserve existing `ByokWireCodec`, `ByokKeyVault`, `BrowserAgentBridgeAdapter`, `GhostDiffBarView`, and `BrowserBarReviewStore` tests)*
  - `web/src/editor/__tests__/editorShell.test.ts` *(modify — update the AgentModal shortcut isolation test to use 2-tab Studio controls and add MCP copy wiring verification; preserve all Ghost-Diff A/B audition & Rehearse airgap tests)*
- **Implementation Requirements:**
  - In `web/src/editor/adapters/__tests__/agentBridgeUi.test.ts`:
    - Update existing `AgentBridgeModalView` construction to supply `onCopyText: vi.fn()`.
    - Add/update tests verifying:
      1. **Zero legacy UI & Tab 1 BYOK Studio:**
         - Assert `agent-copy-prompt-btn`, `agent-prompt-preview`, `agent-reply-input`, and `agent-apply-btn` are all `null`.
         - Assert `agent-tab-byok` is selected by default (`aria-selected="true"`) and `agent-panel-mcp` is hidden.
         - Click each of the 3 starter chips and verify `agent-instruction-input` value and `dispatch` called with `{ type: "UpdateAgentInstruction", instruction }` for `"Split Soprano into S1/S2 divisi"`, `"Fix choral lint warnings"`, and `"Transpose down a major second"`.
      2. **Smart BYOK Provider Presets & `ByokWireCodec` Compatibility:**
         - Select `gemini`, `openai`, `anthropic`, and `custom` on `agent-byok-preset`; assert `agent-byok-protocol`, `agent-byok-endpoint`, `agent-byok-model`, and `modal.vault.readConfig()` update immediately.
         - Verify the `gemini` preset config passes `ByokWireCodec.buildRequest("test", { ...modal.vault.readConfig(), apiKey: "gem-test-key" })` with `ok: true`, `x-goog-api-key` header, and zero `?key=` query param.
         - Assert `agent-validation-error` renders with `role="alert"` and `agent-copy-error-btn` invokes `onCopyError`.
         - Assert zero `globalThis.fetch` calls occur during construction, `render()`, preset switching, tab switching, or MCP self-test.
      3. **Tab 2 MCP Onboarding & Live Self-Test + Defensive Fallback:**
         - Switch to `agent-tab-mcp`; cycle `agent-mcp-client-antigravity`, `agent-mcp-client-claude`, and `agent-mcp-client-cursor` and verify exact `--configure-mcp <client>`, `install-jiwa-cli.sh`, and config path (`~/.gemini/config/mcp_config.json`, `claude_desktop_config.json`, `~/.cursor/mcp.json`) plus JSON snippet (`mcpServers.jiwa`).
         - Click install copy, config copy, and starter prompt copy buttons; assert `onCopyText` receives the install command, JSON config, and `#s=1...` rehearsal-link prompt.
         - Mock `(globalThis as Record<string, unknown>).__jiwaMcp = { handleMcpRequest }` (restoring/deleting in `try/finally`) returning all 7 canonical MCP tools (`validate_score`, `lint_score`, `dispatch_commands`, `compile_playback`, `encode_rehearsal_link`, `import_musicxml`, `export_musicxml`) plus verify XSS safety (`<img src=x onerror=1>` tool name rendered as literal text, 0 `<img>` nodes); click `agent-mcp-selftest-btn` and assert all 7 tools display as ready.
         - Test graceful non-throwing fallback when `__jiwaMcp` is `undefined`, throws synchronously, or returns malformed JSON / JSON-RPC error.
  - In `web/src/editor/__tests__/editorShell.test.ts`:
    - Update the `"isolates AgentModal shortcuts..."` test:
      - Open modal via `[data-testid="agent-bridge-btn"]`, verify `focusScope === "AgentModal"`.
      - Dispatch shortcut keys (`"a"`, `"g"`, `" "`, `"\\"`, `"z"` with `ctrlKey: true`) on `[data-testid="agent-instruction-input"]` and assert `0` score mutations, stopped playback, and Arrange posture preserved.
      - Set `[data-testid="agent-byok-endpoint"]` to `"http://remote.example/v1"` (dispatch `input` event) and click `[data-testid="agent-byok-send-btn"]`; assert `0` score mutations, `0` `agentBridge.byokCalls`, and `[data-testid="agent-validation-error"]` visible (`hidden === false`, `role="alert"`).
      - Switch to `[data-testid="agent-tab-mcp"]`, click `[data-testid="agent-mcp-copy-install-btn"]`, and assert `files.copied` contains `install-jiwa-cli.sh` (also confirm clipboard rejection emits zero unhandled rejections).
      - Dispatch `Escape` keydown and assert `focusScope === "Canvas"`, `agentModalOpen === false`, and `ui.focusCanvas()` called.
    - Keep all existing Ghost-Diff A/B audition, `BatchCommand` Accept, full-score rollback, and Rehearse 0-node airgap tests intact and passing.
- **`oracle`:**
  ```bash
  npx --prefix web vitest run src/editor/adapters/__tests__/agentBridgeUi.test.ts src/editor/__tests__/editorShell.test.ts src/editor/domain/__tests__/domainPurity.test.ts src/editor/domain/__tests__/valueObjects.test.ts
  ```
- **`done_when`:** All 4 Vitest suites pass with zero skipped/weakened assertions and zero console errors or unhandled promise rejections.

---

### `AGS-05` — Full Verification, Scope Guardrail, Ontology & Frozen Goal Oracle Gate (`5/8 = 62.5%`)
- **`deps`:** `["AGS-04"]`
- **`blast_radius`:** Verification-only (zero file edits; proves Gates 1–3 of `01-destination-document.md` and Charter Path Guardrails).
- **Implementation Requirements:**
  - Verify Gate 1: zero occurrences of `agent-copy-prompt-btn`, `agent-prompt-preview`, `agent-reply-input`, `agent-apply-btn` in `agentBridgeModalView.ts`; all 7 required Studio/MCP markers present; file `<= 500` LOC.
  - Verify Gate 2: `npm --prefix web run typecheck && npm --prefix web run test && npm --prefix web run build` passes cleanly (including `domainPurity.test.ts` and `valueObjects.test.ts` 15-interface `ports.ts` check).
  - Verify `bizwf ontology check` exits `0`.
  - Verify `git diff --name-only main` contains zero edits outside the 5 exclusive target files and `docs/epics/agent-studio-byok-and-mcp-onboarding/**` (zero edits to `pkg/`, `cmd/`, `web/src/contracts/`, `web/src/editor/domain/`, `web/src/styles/tokens.css`, `web/e2e/`, `docs/ontology.cue`, `scripts/`, `.bizwf/goals/`, `.github/workflows/`, `Makefile`, `go.mod`, `go.sum`).
  - Run `./scripts/goal-arrange-ergonomics-oracle.sh` (expected exit `1` until Epic 4 adds `web/e2e/arrange-ergonomics-and-mcp.spec.ts` for checks 6–8) and verify `BIZWF_ORACLE_METRIC >= 62.5` (`checks=5/8`) with zero failures on checks 1–5 (`check:go-core-adjacent-add-part-and-zero-regression`, `check:spacing-and-layout-token-system`, `check:agent-studio-no-copy-prompt-and-mcp-tutorial`, `check:parts-divisi-and-grouped-palettes-contracts`, `check:web-typecheck-and-unit-tests`).
- **`oracle`:**
  ```bash
  ! grep -nE 'agent-copy-prompt-btn|agent-prompt-preview|agent-reply-input|agent-apply-btn' web/src/editor/adapters/agentBridgeModalView.ts && \
  test "$(wc -l < web/src/editor/adapters/agentBridgeModalView.ts)" -le 500 && \
  npm --prefix web run typecheck && npm --prefix web run test && npm --prefix web run build && \
  bizwf ontology check && \
  test -z "$(git diff --name-only main -- pkg cmd web/src/contracts web/src/core-client web/src/engraver web/src/playback web/src/editor/domain web/src/editor/adapters/byokComposeAdapter.ts web/src/styles/tokens.css web/e2e docs/ontology.cue testdata/corpus scripts/goal-arrange-ergonomics-oracle.sh scripts/install-jiwa-cli.sh scripts/goal-verify.sh .bizwf/goals .github/workflows Makefile go.mod go.sum)" && \
  (./scripts/goal-arrange-ergonomics-oracle.sh > /tmp/agent-studio-oracle.out 2>&1 || true) && \
  cat /tmp/agent-studio-oracle.out && \
  grep -q '^BIZWF_ORACLE_METRIC=' /tmp/agent-studio-oracle.out && \
  awk -F= '/^BIZWF_ORACLE_METRIC=/{exit !($2 >= 62.5)}' /tmp/agent-studio-oracle.out && \
  ! grep -qE '^FAIL check:(go-core-adjacent-add-part-and-zero-regression|spacing-and-layout-token-system|agent-studio-no-copy-prompt-and-mcp-tutorial|parts-divisi-and-grouped-palettes-contracts|web-typecheck-and-unit-tests):' /tmp/agent-studio-oracle.out && \
  rm -f /tmp/agent-studio-oracle.out
  ```
- **`done_when`:** Every command in the oracle exits `0`, `bizwf ontology check` exits `0`, zero protected or out-of-scope files are modified, and `./scripts/goal-arrange-ergonomics-oracle.sh` reports `checks=5/8` (`BIZWF_ORACLE_METRIC=62.5`) with all 5 non-E2E checks passing.
