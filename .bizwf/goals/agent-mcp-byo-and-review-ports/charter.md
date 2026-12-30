---
goal_id: agent-mcp-byo-and-review-ports
repo_slug: edCariadhy/jiwa
max_epics: 4
metric_direction: higher
---

# Agent Discovery, Shared MCP (WASM + CLI), BYO-Agent/BYOK Compose & Review Ports

Make `jiwa` agent-native at zero server cost while establishing the provider-agnostic Open Extension Ports (Roadmap #2) that external agents and review providers plug into cleanly without mutating `pkg/core` directly.

1. **Agentic Discovery (`web/public/llms.txt`, `web/public/ai.json`, `README.md`):**
   - Publish a static, offline-safe `llms.txt` and machine-readable `ai.json` documenting `jiwa`'s `.jiwa.json` AST, typed Command contract, `jiwa-cli` subcommands, and MCP tool schema.
2. **Shared Pure-Go MCP JSON-RPC 2.0 Engine (`pkg/mcp/`, `cmd/jiwa-cli`, `cmd/jiwa-wasm`):**
   - Implement a stdlib-only MCP JSON-RPC 2.0 router (`initialize`, `tools/list`, `tools/call`) exposing deterministic tools over `pkg/core`: `validate_score`, `lint_score`, `dispatch_commands`, `compile_playback`, `encode_rehearsal_link`, `import_musicxml`, and `export_musicxml`.
   - Expose the exact same router via **`jiwa-cli mcp`** (newline-delimited JSON-RPC over stdio for local agents) and **`cmd/jiwa-wasm`** (`globalThis.__jiwaMcp.handleMcpRequest(jsonStr)`) while keeping `jiwa-core.wasm` strictly `< 2.5 MB` gzipped.
3. **Arrange-Only BYO-Agent & BYOK Compose Modal (`web/src/`, `web/e2e/`):**
   - Mount a compact `[data-testid="agent-bridge-btn"]` trigger inside existing header Group 5 (preserving `.jiwa-header` height `<= 40px`, `.jiwa-header-control` count `<= 6`, and **0** visible nodes in Rehearse posture) plus a `Cmd+K` palette entry.
   - **Copy Prompt Packet (`[data-testid="agent-copy-prompt-btn"]`):** Builds a self-contained prompt containing the user's instruction, compact `.jiwa.json` score snapshot, active rule-pack lint diagnostics, and strict JSON reply contract.
   - **Paste & Apply (`[data-testid="agent-reply-input"]`, `[data-testid="agent-apply-btn"]`):** Validates agent JSON (Score or Command array) fail-closed through WASM before mutating state; shows a copyable validation error on failure without corrupting the score.
   - **Optional Browser-Local BYOK Compose:** Allows supplying an OpenAI-compatible/Gemini/Anthropic API key in browser storage/memory only (zero server proxy, zero hardcoded keys) to compose/edit choral or orchestral scores through `pkg/core` commands.
4. **Provider-Agnostic Open Extension Ports (`web/src/contracts/`, `web/src/editor/`):**
   - **Ghost-Note Diff & A/B Audition:** Preview proposed Commands translucently on the canvas with `[data-testid="ghost-diff-audition-btn"]` (Original vs. Proposed) and `[data-testid="ghost-diff-accept-btn"]` before committing undoable mutations.
   - **Bar-Level Review & Crop Overlay Slot:** Narrow read-only overlay contract (`measureId -> { severity, message, cropImageUrl? }`) rendering `[data-testid="bar-review-badge"]` indicators and optional cropped source-scan comparison popover with zero commercial provider lock-in.

## Scope & Paths

- **Allowed:** `pkg/mcp/**`, `cmd/**`, `web/src/**`, `web/e2e/**`, `web/public/llms.txt`, `web/public/ai.json`, `docs/epics/**`, `README.md`
- **Forbidden:** `scripts/goal-agent-mcp-oracle.sh`, `scripts/goal-verify.sh`, `testdata/corpus/**`, `docs/ontology.cue`
- **Oracle:** `./scripts/goal-agent-mcp-oracle.sh` (`metric_direction: higher`, 7/7 checks = 100.0%)
- **Verify:** `./scripts/goal-verify.sh`
- **Budget:** `max_epics: 4`

## Pass Bar (7/7 Deterministic Checks)

1. `check:go-core-zero-regression` — Pure Go core tests pass (`-race`), zero `float64` in pure core packages, and `jiwa-core.wasm` builds `< 2.5 MB` gzipped.
2. `check:llms-and-ai-discovery-files` — `web/public/llms.txt` and valid JSON `web/public/ai.json` exist, document `jiwa-cli` + MCP tools, and contain zero private paths or credentials.
3. `check:cli-mcp-stdio-jsonrpc` — `jiwa-cli mcp` handles `initialize`, `tools/list`, and `tools/call` (`lint_score`) cleanly over stdio JSON-RPC 2.0.
4. `check:wasm-mcp-jsonrpc-bridge` — `cmd/jiwa-wasm` exports `__jiwaMcp` / `handleMcpRequest` and passes `go test -race -count=1 ./cmd/...`.
5. `check:web-typecheck-and-unit-tests` — `npm --prefix web run typecheck` and `npm --prefix web run test` pass (preserving `valueObjects.test.ts` 15-interface ISP invariant in `web/src/editor/domain/ports.ts`).
6. `check:e2e-byo-agent-byok-and-rehearse-airgap` — Playwright `web/e2e/agent-byo-and-review.spec.ts` passes Copy Prompt, Paste & Apply (valid + fail-closed error), Rehearse `0`-node airgap, and header detox invariants.
7. `check:e2e-ghost-diff-and-bar-review-port` — Same Playwright E2E verifies Ghost-Note A/B audition + accept and Bar-Review crop overlay slot with zero hardcoded secrets or external cloud URLs.

## Locked Contracts

- **ISP Gate (`web/src/editor/domain/ports.ts`):** Keep exactly `15` `export interface` blocks (`<= 4` methods each); declare new editor ports (`AgentBridgePort`, `BarReviewOverlayPort`) as `export type ... = { ... }` aliases following `TimbreStoragePort` and `RulePackPort`.
- **Pure Go Core Isolation:** Keep `pkg/core/**` completely stdlib-only and zero-`float64`; house the MCP JSON-RPC router in `pkg/mcp` outside `pkg/core`.
- **Offline-First:** Zero network requests during normal boot/editing/testing; BYOK compose runs strictly on explicit user trigger with user-provided credentials.
