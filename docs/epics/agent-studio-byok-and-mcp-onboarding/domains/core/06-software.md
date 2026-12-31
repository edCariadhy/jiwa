# 06. Software Implementation Report — `core` (`agent-studio-byok-and-mcp-onboarding`)

> **Epic:** `agent-studio-byok-and-mcp-onboarding` (`jiwa` — Goal `arrange-studio-ergonomics-and-mcp-onboarding`, Vertical Epic 3 of 4, `--type fast`)  
> **Bounded Domain:** `core`  
> **Upstream Contracts:** [05b-tasks.md](./05b-tasks.md) | [docs/ontology.cue](../../../../ontology.cue) | [AGENTS.md](../../../../../AGENTS.md)  
> **Status:** Complete & Ready for Tier 2 Tech Lead Review (`AGS-01`–`AGS-05` green; `goal-arrange-ergonomics-oracle.sh` at `5/8 = 62.5%`)

---

## 1. Summary of Changes

Replaced the legacy copy-paste prompt modal with an accessible 2-tab **Agent Studio** modal (`AI Compose (BYOK)` + `Connect Agent (MCP)`), wired safe clipboard callbacks through `EditorShell`, tokenized all Studio CSS rules in `editor.css`, and added unit + shell integration tests strictly within the 5-file blast radius.

### Files Modified (Exclusive 5-File Scope)

| File | Action | LOC | Purpose |
| :--- | :--- | :---: | :--- |
| `web/src/editor/adapters/agentBridgeModalView.ts` | Modified | 480 | Removed legacy copy-paste UI (`agent-copy-prompt-btn`, `agent-prompt-preview`, `agent-reply-input`, `agent-apply-btn`, `showCopyOutcome`, `canSubmitReply`, unused `AgentPromptPacketBuilder`). Added `BYOK_PROVIDER_PRESETS`, `ByokKeyVault` preset helpers defaulting to Gemini + volatile memory, `McpOnboardingGuide` with defensive `runBrowserSelfTest()`, and accessible 2-tab `AgentBridgeModalView` with 3 starter chips, 3 MCP client tabs (`antigravity`, `claude`, `cursor`), `install-jiwa-cli.sh` command + manual JSON config, XSS-safe tool pills (`textContent`), and `#s=1...` first-prompt walkthrough. |
| `web/src/editor/adapters/editorShell.ts` | Modified | 1145 | Passed `onCopyText` into `AgentBridgeModalView`, routed `CopyAgentPrompt` through `copyTextSafely`, and removed deleted `showCopyOutcome` / `copyPromptWithFallback`. |
| `web/src/styles/editor.css` | Modified | 1747 | Replaced legacy `.jiwa-agent-*` rules (including dead `.jiwa-agent-preview-details` and `.jiwa-agent-byok-drawer`) with tokenized 2-tab Studio styles using `var(--space-*)`, `var(--radius-*)`, `var(--text-*)`, and zero external CDN URLs. |
| `web/src/editor/adapters/__tests__/agentBridgeUi.test.ts` | Modified | 708 | Expanded `ByokKeyVault` preset tests and replaced the legacy modal test with 3 Studio tests verifying zero legacy controls, starter chips, all 4 BYOK presets + `ByokWireCodec` Gemini header-only framing, 3 MCP client tabs + exact config paths, live 7-tool `__jiwaMcp` self-test + XSS safety, and graceful fallback for missing/throwing/malformed/error globals. |
| `web/src/editor/__tests__/editorShell.test.ts` | Modified | 795 | Updated the `AgentModal` shortcut isolation test to cover `agent-instruction-input`, fail-closed BYOK endpoint validation (`0` mutations, `0` bridge calls, visible `role="alert"`), MCP install-command copy wiring + rejected-clipboard safety, and `Escape` canvas focus restore. |

---

## 2. Key Architectural & Invariant Verification

- **Zero Legacy Copy-Paste Identifiers:** `agentBridgeModalView.ts` contains `0` occurrences of `agent-copy-prompt-btn`, `agent-prompt-preview`, `agent-reply-input`, or `agent-apply-btn` and stays at `480` LOC (`<= 500`).
- **ISP & Domain Purity:** `AgentModalCallbacks` has exactly `4` callbacks (`dispatch`, `onByokSend`, `onCopyError`, `onCopyText`). `web/src/editor/domain/**` (including `ports.ts` 15-interface invariant) is completely untouched.
- **BYOK Security & Offline Safety:** `ByokKeyVault` defaults to `Gemini` (`https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent`, `gemini-2.5-flash`) with `storageMode: "memory"`, `clearKey()` wipes memory and both web storages, `toSanitizedSummary()` redacts secrets, and zero `fetch` calls occur during construction, `render()`, preset switching, tab switching, or self-test.
- **XSS-Safe & Defensive MCP Self-Test:** `McpOnboardingGuide.runBrowserSelfTest()` guards `globalThis.__jiwaMcp?.handleMcpRequest` with runtime type checks + `try/catch`; tool names render strictly via `document.createElement` + `textContent`.
- **CLI Parity:** Client flags, config paths, and `mcpServers.jiwa` JSON snippet mirror `scripts/install-jiwa-cli.sh` verbatim.
- **TDD Evidence:** Tests were written and confirmed Red (`5 failed | 23 passed`) before implementing `agentBridgeModalView.ts`, `editorShell.ts`, and `editor.css`, then re-run Green (`54/54` files, `429/429` tests).

---

## 3. Verification Evidence

| Check | Result |
| :--- | :--- |
| `AGS-01` Oracle (`agentBridgeModalView.ts` forbidden/required markers + `<= 500` LOC) | Pass (`480` LOC, `0` legacy IDs, all `7` literal markers present) |
| `AGS-02` Oracle (`editorShell.ts` `onCopyText`, zero legacy fallback refs) | Pass |
| `AGS-03` Oracle (`editor.css` zero CDN URLs, zero dead selectors, `var(--space-*) >= 20`) | Pass (`198` `var(--space-*)` usages) |
| `npm --prefix web run typecheck` | Pass (`0` errors) |
| `npm --prefix web run test` | Pass (`54/54` test files, `429/429` tests) |
| `npm --prefix web run build` | Pass (`622ms`) |
| `bizwf ontology check` | Pass (`203 files checked`) |
| Protected-path diff check (`git diff --name-only main -- ...`) | Pass (empty diff) |
| `./scripts/goal-arrange-ergonomics-oracle.sh` | `BIZWF_ORACLE_METRIC=62.5`, `checks=5/8` — Checks 1–5 **PASS** (Checks 6–8 await Epic 4 `web/e2e/arrange-ergonomics-and-mcp.spec.ts`) |

---

## 4. Non-Blocking Observations

- Pre-existing untracked directory `.bizwf/goals/rule-packs-and-engraved-header/` was present before edits and left untouched.
- `web/src/editor/adapters/editorShell.ts` and `web/src/styles/editor.css` remain above 500 LOC globally (pre-existing); edits to both were surgical and confined to Agent Studio wiring/styles.
