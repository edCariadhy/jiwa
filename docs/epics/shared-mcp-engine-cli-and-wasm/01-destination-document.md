# 01. Destination Document — `shared-mcp-engine-cli-and-wasm`

> **Epic:** `shared-mcp-engine-cli-and-wasm` (`jiwa` — Goal `agent-mcp-byo-and-review-ports`, `.bizwf/goals/agent-mcp-byo-and-review-ports/charter.md`, Vertical Epic 1 of 3)  
> **Workflow Track:** `--type swe` (multi-domain vertical slice across pure Go MCP router `pkg/mcp/**`, stdio CLI transport `cmd/jiwa-cli`, and JS/WASM bridge `cmd/jiwa-wasm`)  
> **Classification:** `dev_needed: true` | `fe_needed: false` | `state_diagram_needed: false`

- **Goal:** `agent-mcp-byo-and-review-ports` (`.bizwf/goals/agent-mcp-byo-and-review-ports/charter.md`)
- **Rationale:** Start with the foundational pure-Go MCP JSON-RPC 2.0 router (`pkg/mcp`) and its dual transports (`jiwa-cli mcp` over stdio and `cmd/jiwa-wasm` `globalThis.__jiwaMcp.handleMcpRequest`). This immediately flips 2 of the 5 failing oracle checks (`check:cli-mcp-stdio-jsonrpc` and `check:wasm-mcp-jsonrpc-bridge`, raising `BIZWF_ORACLE_METRIC` from `28.57` to `57.14`) while locking down the exact deterministic MCP tool schemas before documenting them in `llms.txt`/`ai.json` and wiring the TypeScript BYO-Agent modal and Open Extension Ports in Epics 2 and 3.

## Target Paths

- `pkg/mcp/**`
- `cmd/jiwa-cli/main.go`
- `cmd/jiwa-cli/main_test.go`
- `cmd/jiwa-wasm/main.go`
- `cmd/jiwa-wasm/mcp_bridge.go`
- `cmd/jiwa-wasm/protocol_test.go`
- `docs/epics/shared-mcp-engine-cli-and-wasm/**`

## Verification Criteria

- Implement stdlib-only `pkg/mcp` JSON-RPC 2.0 router outside `pkg/core` handling `initialize`, `notifications/initialized`, `tools/list`, and `tools/call` for all 7 deterministic tools (`validate_score`, `lint_score`, `dispatch_commands`, `compile_playback`, `encode_rehearsal_link`, `import_musicxml`, `export_musicxml`) with complete JSON `inputSchema` definitions and fail-closed error responses.
- Add `jiwa-cli mcp` subcommand in `cmd/jiwa-cli/main.go` serving newline-delimited JSON-RPC 2.0 over stdio with large-payload line support (`> 64 KiB` for full multi-part scores and MusicXML documents) and zero breaking changes to existing CLI subcommands.
- Export `globalThis.__jiwaMcp` with `handleMcpRequest(jsonStr)` in `cmd/jiwa-wasm/main.go` backed by host-testable `cmd/jiwa-wasm/mcp_bridge.go` sharing the exact `pkg/mcp` router, with bounded payload validation and clean disposal in `dispose()`.
- `go test -race -count=1 ./pkg/core/... ./pkg/mcp/... ./cmd/...` passes with zero `float64` introduced in `pkg/core` and zero modifications to `pkg/core/**`.
- `GOOS=js GOARCH=wasm go build -ldflags="-s -w" -o web/public/jiwa-core.wasm ./cmd/jiwa-wasm` succeeds with gzipped artifact size strictly under `2.5 MB` (`2,621,440` bytes).
- `./scripts/goal-agent-mcp-oracle.sh` passes `check:go-core-zero-regression`, `check:cli-mcp-stdio-jsonrpc`, `check:wasm-mcp-jsonrpc-bridge`, and `check:web-typecheck-and-unit-tests` (`>= 4/7` checks, `BIZWF_ORACLE_METRIC >= 57.14`).

## Charter Path Guardrails (Hard Proof Gate)

- **Allowed Paths:** `pkg/mcp/**`, `cmd/**`, `web/src/**`, `web/e2e/**`, `web/public/llms.txt`, `web/public/ai.json`, `docs/epics/**`, `README.md`
- **Forbidden Paths:** `scripts/goal-agent-mcp-oracle.sh`, `scripts/goal-verify.sh`, `testdata/corpus/**`, `docs/ontology.cue`
- **Protected Paths:** `.bizwf/goals/**`, `docs/ontology.cue`, `.github/workflows/**`, `Makefile`, `go.mod`, `go.sum`, `scripts/goal-agent-mcp-oracle.sh`, `scripts/goal-verify.sh`
- Any file outside Allowed Paths or matching Forbidden/Protected Paths fails post-epic proof verification.

---

# 01. Destination Document

## Essential Problem & Outcome

### The Problem
`jiwa` already provides a pure-Go symbolic score core (`pkg/core`), a native CLI (`cmd/jiwa-cli`), and a browser WASM bridge (`cmd/jiwa-wasm`), yet external AI agents (local coding agents over stdio and browser-side BYO-agent / WebMCP integrations) have no standardized, deterministic Model Context Protocol (MCP) surface to inspect, lint, mutate, compile, or interchange scores:
1. **No Shared MCP Router (`pkg/mcp` missing):** Calling `jiwa` from an MCP client currently requires bespoke shell wrappers around ad-hoc CLI flags, duplicating validation, schema documentation, and error handling across native and browser runtimes.
2. **CLI Arity & Framing Gap (`cmd/jiwa-cli/main.go`):** `run()` hard-requires `len(args) >= 2` (blocking zero-argument subcommands like `jiwa-cli mcp`) and has no newline-delimited JSON-RPC 2.0 stdio loop capable of streaming full multi-part `.jiwa.json` or MusicXML payloads (`> 64 KiB`).
3. **No Browser MCP Entrypoint (`cmd/jiwa-wasm`):** `cmd/jiwa-wasm/main.go` exports only `globalThis.__jiwaCore` for interactive UI session mutations and lacks a stateless `globalThis.__jiwaMcp.handleMcpRequest(jsonStr)` bridge sharing the exact same MCP protocol and tool schemas as `jiwa-cli mcp`.

### Target Outcome & Measurable Exit Criteria
Deliver a **stdlib-only, pure-Go MCP JSON-RPC 2.0 router (`pkg/mcp`)** mounted identically on **`jiwa-cli mcp` (stdio)** and **`cmd/jiwa-wasm` (`globalThis.__jiwaMcp.handleMcpRequest`)**, advancing `./scripts/goal-agent-mcp-oracle.sh` from **`2/7` (`28.57%`) to `4/7` (`57.14%`)** with zero modifications to `pkg/core/**` or `go.mod`, while staying strictly below the `2.5 MB` gzipped WASM budget.

- **Measurable Exit Criteria:**
  1. **Stdlib-Only Shared MCP Router (`pkg/mcp/**`):** Implements JSON-RPC 2.0 dispatch (`initialize`, `notifications/initialized`, `tools/list`, `tools/call`) with zero third-party dependencies and zero edits to `pkg/core/**`. Exposes all 7 deterministic, stateless tools with complete JSON `inputSchema` definitions:
     - `validate_score` — validates a `.jiwa.json` score object via `score.DecodeJSON` and returns summary metadata (part/measure counts, title, tempo).
     - `lint_score` — evaluates a score with built-in rule pack (`choral` default, `strings`, `keyboard`, `none`) or custom JSON rule pack via `lint.AnalyzeWithPack`.
     - `dispatch_commands` — applies an ordered array of typed `score.Command` objects atomically against a score in a fresh `session.Session`, returning the updated score, affected measure IDs, and diagnostics (never mutating caller/global state).
     - `compile_playback` — compiles a score into a deterministic `playback.Plan` (`humanize` optional, default `true`).
     - `encode_rehearsal_link` — encodes a score and optional `RehearsalLinkParams` (`mode`, `focus`, `loop`, `rate`) into a `#s=1.<jw1>` rehearsal hash.
     - `import_musicxml` — imports UTF-8 MusicXML (`xml`) or base64-encoded `.mxl` ZIP (`mxlBase64`) into a canonical `score.Score` + sorted `warnings`.
     - `export_musicxml` — exports a `score.Score` to canonical MusicXML `<score-partwise>` text.
  2. **Stdio CLI Transport (`cmd/jiwa-cli`):** Adds `jiwa-cli mcp` serving newline-delimited JSON-RPC 2.0 over stdin/stdout with bounded large-payload support (`> 64 KiB`, up to multi-MiB scores/MusicXML), suppressing stdout output for JSON-RPC notifications (`notifications/initialized`), exiting `0` cleanly on EOF, and preserving 100% backward compatibility across all existing `jiwa-cli` subcommands.
  3. **Host-Testable WASM MCP Bridge (`cmd/jiwa-wasm`):** Adds `cmd/jiwa-wasm/mcp_bridge.go` (host-testable under `go test -race -count=1 ./cmd/...`) with bounded payload validation (`MCPPayloadPolicy`) and wires `globalThis.__jiwaMcp.handleMcpRequest(jsonStr)` in `cmd/jiwa-wasm/main.go`, cleaning up both `__jiwaCore` and `__jiwaMcp` inside `dispose()`.
  4. **Verification & Size Gate:** `go test -race -count=1 ./pkg/core/... ./pkg/mcp/... ./cmd/...` passes; `GOOS=js GOARCH=wasm go build -ldflags="-s -w" -o web/public/jiwa-core.wasm ./cmd/jiwa-wasm` produces a gzipped binary strictly `< 2,621,440` bytes (`2.5 MB`, baseline `2,084,625` bytes); `./scripts/goal-agent-mcp-oracle.sh` passes `>= 4/7` checks (`57.14%`).

---

## Falsification & Scope (`dev_needed`)

### Classification Rationale
- **`--type swe`**: Multi-domain Go vertical slice spanning a new shared protocol package (`pkg/mcp/**`), CLI stdio transport (`cmd/jiwa-cli`), and JS/WASM bridge (`cmd/jiwa-wasm`).
- **`dev_needed: true` | `fe_needed: false`**: Requires pure-Go router, CLI, and WASM bridge implementation and race-checked tests, with zero TypeScript/UI changes (BYO-Agent modal, `llms.txt`/`ai.json`, and Open Extension Ports are cleanly sequenced in Epics 2 and 3).
- **`state_diagram_needed: false`**: Deliberate opt-out. `pkg/mcp` is a stateless, pure-function JSON-RPC 2.0 request/response router (`request JSON -> response JSON`) with no multi-stage workflow lifecycle, approval gate, or persistent session state transitions; WASM `dispose()` is a trivial existing `active -> disposed` guard.

### Anti-Agreement Challenges & Zero-Code Falsification Findings
A zero-code audit of `cmd/jiwa-cli/main.go`, `cmd/jiwa-wasm/{main,protocol,rulepack_bridge}.go`, `pkg/core/purity_test.go`, `go.mod`, `web/src/editor/adapters/demoAbideWithMe.json`, and `scripts/goal-agent-mcp-oracle.sh` surfaced **seven concrete engineering traps** that must be designed around upfront:

1. **CLI Top-Level Arity Guard Trap (`cmd/jiwa-cli/main.go:88`):**
   - *Empirical finding:* `run(args, ...)` rejects `len(args) < 2` unconditionally before switching on `subcmd`. Oracle Check 3 invokes `[cli_path, "mcp"]` with `len(args) == 1`. Leaving the top-level guard unchanged immediately breaks `jiwa-cli mcp`.
   - *Decision:* Change the top-level guard to `len(args) < 1`, route `case "mcp":` directly (rejecting any unexpected trailing positional args/flags fail-closed), and enforce `len(args) < 2` for subcommands that require a target argument.
2. **Stdio 64 KiB Scanner Limit Trap (`demoAbideWithMe.json` = 53,387 bytes):**
   - *Empirical finding:* Go's default `bufio.Scanner` truncates/errors at `65,536` bytes (`bufio.MaxScanTokenSize`). Even a 4-part hymn (`demoAbideWithMe.json`) is `53.4 KiB` raw before JSON-RPC wrapping, and an 8-voice `SSAATTBB` score or full MusicXML document easily exceeds `64 KiB`.
   - *Decision:* Read newline-delimited JSON-RPC frames via a bounded `bufio.Reader` (`ReadBytes('\n')` / capped line reader up to `MaxMCPMessageBytes`, e.g., `16 MiB` or `32 MiB`) rather than an unconfigured `bufio.Scanner`, returning a JSON-RPC `-32600` (Invalid Request) error on oversized frames instead of crashing or silently dropping lines.
3. **JSON-RPC 2.0 Notification & Polymorphic `id` Semantics (`notifications/initialized`):**
   - *Empirical finding:* MCP clients send `notifications/initialized` with **no `id` field**, and JSON-RPC 2.0 §4.1 forbids emitting any response for notifications. Additionally, JSON-RPC 2.0 permits `id` to be a number, string, or `null`.
   - *Decision:* Represent `Request.ID` as `*json.RawMessage` (`nil` = notification -> return `("", false)` so stdio writes nothing and WASM returns `""`; non-nil = request -> echo `id` verbatim in the response). Handle `notifications/initialized` (and unknown `notifications/*`) silently as notifications.
4. **Two-Tier Error Contract (JSON-RPC Protocol Error vs. MCP Tool `isError: true`):**
   - *Empirical finding:* Oracle Check 3 asserts `responses[3]["result"]` is a dict with `not call_res.get("isError")` for a valid `lint_score` call. In MCP (`2024-11-05`), wire/protocol errors (malformed JSON `-32700`, invalid request `-32600`, unknown method `-32601`, invalid params / unknown tool `-32602`) belong in the JSON-RPC `error` object, while domain failures inside a known tool (invalid score, bar overflow, unknown rule pack, malformed MusicXML) belong in `result: { content: [{ type: "text", text: "<DomainError JSON>" }], isError: true }`.
   - *Decision:* Enforce this exact two-tier separation in `pkg/mcp` so agents can deterministically distinguish transport/schema mistakes from musical domain errors (`score.DomainError`).
5. **Pure Core Purity Gate & Zero-Dependency Constraint (`pkg/core/purity_test.go`, `go.mod`):**
   - *Empirical finding:* `pkg/core/purity_test.go:90` walks `pkg/core/` and fails if any non-test `.go` file sits outside the 8 declared domains or introduces `float64`. `go.mod` is a Protected Path, prohibiting third-party MCP SDK dependencies.
   - *Decision:* House the router strictly in `pkg/mcp/**` (outside `pkg/core/`), importing only Go stdlib and existing `pkg/core/{score,session,lint,playback,musicxml}` packages, with zero changes to `pkg/core/**` or `go.mod`.
6. **WASM Bounded-String Extraction, Host Testability & Disposal Parity (`cmd/jiwa-wasm/main.go`):**
   - *Empirical finding:* `cmd/jiwa-wasm/main.go` carries `//go:build js && wasm` (not executed by host `go test`), boxes primitive JS strings via `objectCtor.Invoke(arg).Get("length").Int()` to enforce O(1) payload caps under strict CSP, and cleans up `globalThis.__jiwaCore` and all `js.Func` handles inside `dispose()`. Baseline gzipped WASM size is `2,084,625` bytes (~1.99 MiB), leaving `~536 KB` of gzip headroom under the `2,621,440` byte budget.
   - *Decision:* Place all testable MCP bridge logic and `MCPPayloadPolicy` in build-tag-free `cmd/jiwa-wasm/mcp_bridge.go` (tested by `cmd/jiwa-wasm/protocol_test.go` under `-race`), mount `globalThis.__jiwaMcp` with `handleMcpRequest(jsonStr)` in `cmd/jiwa-wasm/main.go` using the same `objectCtor` O(1) length check, and delete `globalThis.__jiwaMcp` + nil out the handler inside `dispose()`.
7. **Inline JSON Object Arguments & Stateless Tool Purity:**
   - *Empirical finding:* Oracle Check 3 passes `"arguments": {"score": demo_score, "pack": "choral"}` where `score` is an inline JSON object (`json.RawMessage`), not an escaped JSON string. Mutating `BridgeHandler.session` from `globalThis.__jiwaMcp` would silently corrupt the interactive editor's undo stack.
   - *Decision:* Accept `score` as an inline JSON object (`json.RawMessage`) across all score-taking tools (`validate_score`, `lint_score`, `dispatch_commands`, `compile_playback`, `encode_rehearsal_link`, `export_musicxml`), and execute every MCP tool purely and statelessly (fresh `session.Session` inside `dispatch_commands`), keeping `globalThis.__jiwaMcp` completely isolated from `globalThis.__jiwaCore`'s interactive session.

### Explicit In-Scope vs. Out-of-Scope Boundaries
- **In Scope:**
  - `pkg/mcp/**`: Stdlib-only MCP JSON-RPC 2.0 protocol types, router (`initialize`, `notifications/initialized`, `tools/list`, `tools/call`), complete JSON `inputSchema` definitions, all 7 stateless tool handlers over `pkg/core`, bounded stdio framing helper, and comprehensive `-race` unit/golden tests.
  - `cmd/jiwa-cli/main.go` & `cmd/jiwa-cli/main_test.go`: `jiwa-cli mcp` stdio subcommand sharing `pkg/mcp`, large-payload framing (`> 64 KiB`), and regression tests for existing subcommands.
  - `cmd/jiwa-wasm/mcp_bridge.go`, `cmd/jiwa-wasm/main.go`, & `cmd/jiwa-wasm/protocol_test.go`: Host-testable `MCPBridgeHandler`, `MCPPayloadPolicy`, `globalThis.__jiwaMcp.handleMcpRequest(jsonStr)` export, `dispose()` cleanup, and WASM gzip budget (`< 2.5 MB`).
- **Explicitly Out of Scope (Deferred to Epics 2–3 or Non-Goals):**
  - `web/public/llms.txt`, `web/public/ai.json`, and `README.md` agentic discovery docs (Epic 2).
  - Arrange-only BYO-Agent & BYOK Compose modal, Ghost-Note Diff & A/B Audition, Bar-Level Review & Crop Overlay ports, and `web/e2e/agent-byo-and-review.spec.ts` (Epics 2–3).
  - Any edits to `pkg/core/**`, `go.mod`, `go.sum`, `scripts/goal-agent-mcp-oracle.sh`, `scripts/goal-verify.sh`, `testdata/corpus/**`, or `docs/ontology.cue`.
  - Stateful/persistent MCP sessions, network/HTTP SSE transports, or external MCP SDK dependencies.

---

## Nominated Research Council Experts

```yaml
nominated_personas:
  - mcp-jsonrpc-protocol-architect    # Stdlib-only JSON-RPC 2.0 & MCP 2024-11-05 semantics (notifications, polymorphic IDs, two-tier protocol vs. tool isError, strict inputSchema for all 7 tools)
  - cli-stdio-framing-specialist      # jiwa-cli mcp subcommand routing, >64 KiB bounded stdio framing, EOF/error handling, zero regression on existing CLI commands
  - wasm-bridge-and-budget-engineer   # Host-testable cmd/jiwa-wasm/mcp_bridge.go, O(1) CSP-safe bounded string extraction, __jiwaMcp lifecycle & dispose() cleanup, <2.5 MB gzip WASM budget
```
