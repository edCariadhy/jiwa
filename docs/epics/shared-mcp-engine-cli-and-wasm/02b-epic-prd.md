# 02b. Epic PRD — `shared-mcp-engine-cli-and-wasm`

> **Epic:** `shared-mcp-engine-cli-and-wasm` (Goal `agent-mcp-byo-and-review-ports`, Vertical Epic 1 of 3)  
> **Upstream Gate:** `01-destination-document.md` (`approved_by: goal-charter:agent-mcp-byo-and-review-ports`, human charter approved)  
> **Classification:** `dev_needed: true`, `fe_needed: false`, `state_diagram_needed: false` (pure stateless JSON-RPC 2.0 request/response router with no multi-stage workflow lifecycle; WASM disposal is a single-step `active -> disposed` teardown)  
> **Planned Bounded Domains:** `mcp-core-router` (Wave 1), `cli-mcp-stdio` (Wave 2), and `wasm-mcp-bridge` (Wave 2)  
> **Research Council Roster:** Product Manager, Software Architect, MCP JSON-RPC Protocol Architect, CLI Stdio Framing Specialist, WASM Bridge & Budget Engineer

---

## In Three Sentences

External coding assistants and browser tools cannot currently inspect, check, edit, or convert Jiwa scores through a standard tool protocol without fragile shell wrappers or duplicated parsing logic. This epic adds one shared, zero-dependency Go router exposing seven deterministic score tools identically over the command line and inside the browser WebAssembly runtime. Keeping the router stateless and outside the musical core preserves exact beat arithmetic, protects interactive editing, and leaves discovery files and UI extensions cleanly scoped to the next two epics.

## At-a-Glance Snapshot

| Dimension | Decision |
| :--- | :--- |
| **Goal Progress** | Advance the agent-MCP oracle from `2/7` (`28.57%`) to `4/7` (`57.14%`) |
| **Shared Router** | Stdlib-only `pkg/mcp` outside `pkg/core` with 7 deterministic tools |
| **Dual Transports** | `jiwa-cli mcp` over stdio and browser `globalThis.__jiwaMcp` |
| **Payload Ceiling** | Shared `32 MiB` cap (`> 64 KiB` scores and base64 `.mxl` archives) |
| **Core & Size Caps** | Zero `pkg/core` or `go.mod` edits; WASM stays under `2.5 MB` gzipped |
| **Out of Scope** | `llms.txt`, `ai.json`, BYO-Agent modal, and Ghost-Diff overlays (Epics 2–3) |

---

## 1. Problem Framing, Worked Flow & Product Vision

### Problem Statement

Jiwa ships a pure Go symbolic score engine (`pkg/core`), a native command-line binary (`cmd/jiwa-cli`), and a browser WebAssembly bridge (`cmd/jiwa-wasm`), yet automated agents face three concrete blockers:

1. **No shared tool protocol:** Calling Jiwa from local or browser agents requires ad-hoc flag parsing and custom error handling, with no machine-readable schemas for the seven core score workflows.
2. **Command-line arity and framing limits:** The CLI rejects any subcommand with fewer than two arguments, blocking zero-argument `jiwa-cli mcp`. It also lacks a bounded newline-delimited reader capable of handling multi-part scores or MusicXML files above `64 KiB`.
3. **No stateless browser MCP bridge:** The WASM module exposes only the mutable interactive editor bridge (`globalThis.__jiwaCore`) and offers no isolated JSON-RPC entrypoint for browser-side agent extensions.

### Concrete Worked Example (Local Agent Linting & Patching a Choir Score)

1. **Start the local tool server:** Developer Maya's coding assistant launches `jiwa-cli mcp` over standard input and output with zero extra flags.
2. **Handshake and discover tools:** The client sends `initialize` (`id: 1`), follows with an `id`-free `notifications/initialized` notice (receiving zero bytes back), and calls `tools/list` (`id: 2`) to discover all seven deterministic tools and their input schemas.
3. **Check a full four-part hymn:** The client sends `tools/call` (`id: 3`) for `lint_score` with the `53.4 KiB` *Abide With Me* score inline and `pack: "choral"`. The server replies on one line with `isError: false` and `0` diagnostics.
4. **Apply an atomic edit safely:** The client calls `dispatch_commands` (`id: 4`) with two score commands. If the second command overflows a measure, the server discards the temporary session and returns `isError: true` with the exact `ErrBarOverflow` details, leaving caller state untouched.
5. **Share the exact same flow in the browser:** In Epic 2, the browser editor will pass the identical JSON-RPC strings to `globalThis.__jiwaMcp.handleMcpRequest(jsonStr)` and receive byte-identical tool results without touching the active editor undo stack.

### Target Personas

| Persona | Environment | Core Job-to-Be-Done | Epic 1 Value Delivered |
| :--- | :--- | :--- | :--- |
| **Local AI Coding Agent** | Stdio child process (`jiwa-cli mcp`) | Validate, lint, edit, compile, and convert scores deterministically | Standard MCP JSON-RPC 2.0 over stdio with `> 64 KiB` support |
| **Browser Extension / Epic 2 UI** | Client-side WASM (`__jiwaMcp`) | Run stateless score tools offline without mutating editor state | Isolated `handleMcpRequest(jsonStr)` sharing exact CLI schemas |
| **Choir & Ensemble Maintainer** | CI scripts and local terminal | Automate score verification and MusicXML interchange cleanly | Zero regressions on existing CLI flags and pure Go core |

### North-Star Measurable Exit Criteria

1. **Pure-Go Router & Zero Core Churn:** `go test -race -count=1 ./pkg/core/... ./pkg/mcp/... ./cmd/...` passes with zero edits to `pkg/core/**` or `go.mod`, zero `float64` in `pkg/mcp` or pure core packages, and deterministic outputs across all seven tools.
2. **WASM Binary Budget:** `GOOS=js GOARCH=wasm go build -ldflags="-s -w" -o web/public/jiwa-core.wasm ./cmd/jiwa-wasm` succeeds with a gzipped size strictly under `2,621,440` bytes (`2.5 MB`, measured baseline `2,084,625` bytes).
3. **Oracle Milestone (`4/7`):** `./scripts/goal-agent-mcp-oracle.sh` passes `check:go-core-zero-regression`, `check:cli-mcp-stdio-jsonrpc`, `check:wasm-mcp-jsonrpc-bridge`, and `check:web-typecheck-and-unit-tests` (`BIZWF_ORACLE_METRIC >= 57.14`).

---

## 2. Research Council Decisions (Resolving All 11 Empirical Traps)

Every decision below comes from a direct code audit of `pkg/core/*`, `cmd/jiwa-cli`, `cmd/jiwa-wasm`, `web/src/core-client/wasmLoader.ts`, and `scripts/goal-agent-mcp-oracle.sh`.

### Decision 1: Polymorphic `RequestID` & Strict Notification Semantics

- **Avoid bare `*json.RawMessage` for `id`:** In Go's `encoding/json`, explicit `"id": null` unmarshals to `nil`, making it indistinguishable from an omitted `id` notification. Represent `id` as a `RequestID{Raw json.RawMessage, Present bool}` value object whose `UnmarshalJSON` always marks `Present = true`.
- **Validate ID types and silence notifications:** Accept JSON strings, finite numbers, or `null` when `Present == true`; reject booleans, arrays, and objects with `-32600 Invalid Request`. Return `(nil, false)` whenever `!Present` (including `notifications/initialized`, unknown `notifications/*`, and `id`-less unknown methods), and reject any `notifications/*` carrying an `id` with `-32600`.
- **Single-object wire framing:** Reject JSON-RPC batch arrays (`[...]`), non-object roots, `jsonrpc != "2.0"`, or empty `method` with `-32600`. Reject malformed JSON or trailing tokens after the first JSON value with `-32700 Parse error`.

### Decision 2: Stateless MCP `2024-11-05` Dispatch & Two-Tier Errors

- **Stateless method routing:** Handle `initialize`, `notifications/initialized`, `ping`, `tools/list`, and `tools/call` without requiring a prior handshake state, so stateless WASM calls and oracle test sequences without `notifications/initialized` succeed cleanly.
- **Tier 1 — JSON-RPC Protocol Errors (`error` field):** Return `-32700` (parse error), `-32600` (invalid request or oversized frame), `-32601` (unknown method), `-32602` (invalid params, unknown tool name, wrong field types, unknown argument keys, missing required fields, empty `commands: []`, or mutual-exclusion violations), and `-32603` (defensive panic recovery or disposed WASM bridge).
- **Tier 2 — Tool Domain Errors (`result.isError: true`):** When argument shapes satisfy `inputSchema` but `pkg/core/*` rejects the domain payload, return a JSON-RPC `result` containing `content: [{ "type": "text", "text": "<compact DomainError JSON>" }]` and `"isError": true`. Always emit explicit `"isError": false` on tool success.

### Decision 3: Single Compact Marshaler with `SetEscapeHTML(false)`

- **Preserve verbatim symbols:** Route every JSON serialization in `pkg/mcp` through one helper using `json.NewEncoder` with `SetEscapeHTML(false)` and trailing newline stripped.
- **Prevent wire corruption:** Standard `json.Marshal` escapes `&`, `<`, and `>`, which corrupts rehearsal links (`&mode=rehearse&focus=all`), MusicXML tags (`<score-partwise>`), and lint inequalities (`>=`).

### Decision 4: Exact Core Semantics for All 7 Tools

- **Inline JSON `score` objects:** All six score-taking tools accept `score` as an inline JSON object (`json.RawMessage`, validated as a JSON object before `score.DecodeJSON`), transparently upgrading v1.0 scores to v2.0. Optional nullable fields accept JSON `null` as omitted while rejecting wrong types with `-32602`.
- **`compile_playback` default `humanize: true`:** Use `*bool` for `humanize` so omitted or `null` defaults to `true` (matching CLI and WASM), avoiding Go's `false` zero value.
- **`encode_rehearsal_link` zero-rate guard:** Because `score.RehearsalLinkParams.Validate()` skips validation when `RateBps == 0`, an explicit `"rate": 0` or `"rate": 0.00001` would silently pass. When `rate` is explicitly present, parse it via `RehearsalLinkParams.UnmarshalJSON` (zero `float64`) and enforce `5000 <= RateBps <= 12500`, returning `ErrInvalidTempo` (`isError: true`) otherwise.
- **`dispatch_commands` atomic session execution:** Reject empty `commands: []` or `> 1024` commands with `-32602`. Pre-decode all elements via `score.UnmarshalCommand` and apply them sequentially to a fresh local `session.NewFromScore(s)` (avoiding `score.BatchCommand` nesting caps). Discard the session on any error for 100% atomic rollback, prefixing `command[i]: ` to `DomainError.Message` while preserving `Code` and `Overflow`.
- **`import_musicxml` XOR & pre-decode bounds:** Require strictly one of `xml` or `mxlBase64` (`-32602` if both or neither). Cap raw `xml` at `32 MiB` and reject ZIP magic (`PK\x03\x04`) in `xml`. For `mxlBase64`, verify `base64.StdEncoding.DecodedLen` is `<= 16 MiB` before decoding to prevent WASM heap spikes, and require ZIP magic after decoding (`ErrUnsupportedMusicXML` on failure).

### Decision 5: Two-Stage CLI Arity Guard (`cmd/jiwa-cli/main.go`)

- **Zero regression on existing subcommands:** Five existing subcommands index `args[1]` directly. Replace the single `len(args) < 2` guard with two stages: reject `len(args) < 1` with usage error, branch immediately on `subcmd == "mcp"` (failing closed with `ErrInvalidTarget` on `stderr` and exit `1` if `len(args) > 1`), then enforce `len(args) < 2` before entering the existing switch.
- **Thin CLI adapter:** Keep `runMCP(stdin, stdout, stderr)` minimal by delegating directly to `pkg/mcp.ServeStdio`. Never write logs, banners, or domain errors to `stdout`.

### Decision 6: Bounded O(1)-Drain Stdio Framing (`pkg/mcp/stdio.go`)

- **Eliminate `64 KiB` truncation and OOM floods:** Existing fixtures such as `testdata/corpus/chamber/corelli-op3no1-grave.xml` (`100 KiB` raw, `> 105 KiB` JSON-escaped) and base64 `.mxl` files (`~21.3 MiB`) breach `bufio.Scanner`'s `64 KiB` default, while `bufio.Reader.ReadBytes('\n')` allocates unbounded memory on newline-free input.
- **Shared `32 MiB` frame ceiling:** Define `MaxMCPMessageBytes = 32 << 20` (`33,554,432` bytes, excluding `\r\n` or `\n`), aligning CLI stdio, WASM `MCPPayloadPolicy`, `MaxWasmImportBytes`, and `maxMXLRootfileBytes`.
- **`ReadSlice('\n')` with O(1) drain:** Read frames using `bufio.ReaderSize(in, 64*1024)` and `ReadSlice('\n')`. If a line exceeds `MaxMCPMessageBytes`, release the partial buffer immediately, drain remaining bytes until `\n` or `io.EOF`, emit one `-32600` (`id: null`) response line, and continue without stream desync.
- **Whitespace, CRLF, EOF, and immediate flush:** Ignore blank or whitespace-only lines silently; handle split `\r\n` across buffer boundaries; process a final valid line lacking trailing `\n` before `io.EOF`; write nothing for notifications; and flush `bufio.Writer` after every response so interactive piped clients never deadlock. Exit `0` on clean `io.EOF` and `1` on fatal I/O errors.

### Decision 7: Host-Testable WASM Bridge, Mount Order & Disposal

- **Build-tag-free `cmd/jiwa-wasm/mcp_bridge.go`:** Define `MCPPayloadPolicy` (defaulting to `mcp.MaxMCPMessageBytes`) and `MCPBridgeHandler` (protected by `sync.RWMutex`, completely separate from `BridgeHandler.session` and `BridgeHandler.rulePacks`) with zero `js && wasm` build tag so `go test -race -count=1 ./cmd/...` exercises every boundary, isolation, and disposal path.
- **Race-free mount order & CSP-safe O(1) length check:** Because `BrowserWasmLoader` polls for `globalThis.__jiwaCore`, mount `globalThis.__jiwaMcp` **before** `globalThis.__jiwaCore` in `cmd/jiwa-wasm/main.go`. Guard disposal first, reject missing, `undefined`, `null`, or non-string arguments with `-32600`, read UTF-16 length in O(1) via `objectCtor.Invoke(arg).Get("length").Int()` before copying into Go memory, return `-32700` on empty/whitespace strings and `-32600` on oversized strings (re-checking UTF-8 byte length after copy), and return `""` for valid notifications.
- **Unified cleanup in `dispose()`:** Register `handleMcpRequest` via the existing `register(...)` helper so its `js.Func` is released inside `disposeOnce.Do`, call `mcpHandler.Dispose()`, nil out `mcpHandler`, and delete both `globalThis.__jiwaMcp` and `globalThis.__jiwaCore`. Any post-dispose invocation returns a deterministic `-32603` JSON-RPC error without panicking.

### Decision 8: WASM Gzip Size Guardrail (`< 2.5 MB`)

- **Zero heavy stdlib additions:** `cmd/jiwa-wasm` already links `encoding/json`, `encoding/base64`, `bufio`, `bytes`, `context`, `errors`, `fmt`, `io`, `sort`, `strconv`, `strings`, and `sync`. `pkg/mcp` and `cmd/jiwa-wasm` MUST NOT import unlinked heavy stdlib packages (`regexp`, `net`, `net/http`, `crypto/*`, `text/template`, `html/template`, `compress/gzip`, `log/slog`, `flag`).
- **Projected budget margin:** Measured baseline is `2,084,625` bytes (`~1.99 MiB`) against the `2,621,440`-byte ceiling (`~524 KiB` headroom). Projected growth is `+10–25 KiB` gzipped, leaving `> 500 KiB` margin for Epics 2–3.

---

## 3. Frozen Protocol, Tool & Adapter Contracts

### JSON-RPC 2.0 & MCP Methods (`pkg/mcp`)

| Method | Kind | Params Shape | Deterministic Result |
| :--- | :--- | :--- | :--- |
| `initialize` | Request | Optional object (`protocolVersion?`, `capabilities?`, `clientInfo?`) | `protocolVersion: "2024-11-05"`, `capabilities.tools.listChanged: false`, `serverInfo` |
| `notifications/initialized` | Notification | Optional object (must omit `id`) | No response (`(nil, false)` -> 0 bytes stdio, `""` WASM) |
| `ping` | Request | Optional empty object | `{}` |
| `tools/list` | Request | Optional `{ cursor? }` object | `{ "tools": [ ...7 ToolDefinitions in fixed order... ] }` |
| `tools/call` | Request | `{ "name": string, "arguments"?: object, "_meta"?: object }` | `{ "content": [{ "type": "text", "text": "<JSON>" }], "isError": bool }` |

### Deterministic Tool Catalog (`tools/list` Canonical Order)

| # | Tool Name | Required / Optional Arguments | Success Payload (`content[0].text` JSON) |
| :--- | :--- | :--- | :--- |
| 1 | `validate_score` | Req: `score` (object) | `valid`, `schemaVersion`, `title`, `composer`, `partCount`, `measureCount`, `tempoBpm`, `timeSignature`, `keySignature`, `parts` |
| 2 | `lint_score` | Req: `score`; Opt XOR: `pack` (default `"choral"`) or `customJson` | `packId`, `packName`, `builtIn`, `diagnosticCount`, `diagnostics` (`[]` non-nil) |
| 3 | `dispatch_commands` | Req: `score`, `commands` (`1..1024` objects); Opt: `pack` | `score` (v2.0), `changed`, `appliedCount`, `affectedMeasureIds`, `createdEventIds`, `diagnostics` |
| 4 | `compile_playback` | Req: `score`; Opt: `humanize` (default `true`), `revision` (`>= 0`) | Canonical `playback.Plan` JSON from `playback.MarshalPlan` |
| 5 | `encode_rehearsal_link` | Req: `score`; Opt: `mode`, `focus`, `loop`, `rate` (`0.5..1.25`) | `score.RehearsalLinkEncodeResult` (`ok`, `hash`, `charLength`) |
| 6 | `import_musicxml` | Req XOR: `xml` (string `<= 32 MiB`) or `mxlBase64` (decoded `<= 16 MiB`) | `musicxml.ImportResult` (`ok`, `score`, sorted `warnings`) |
| 7 | `export_musicxml` | Req: `score` (object) | `{ "xml": "<score-partwise ...>", "byteLength": int }` |

### Go Package & Transport Entrypoints

| Symbol / Entrypoint | Package / File | Contract Summary |
| :--- | :--- | :--- |
| `MaxMCPMessageBytes` | `pkg/mcp` | `32 << 20` (`33,554,432` bytes), shared across CLI and WASM |
| `RequestHandler` | `pkg/mcp` | 1-method ISP port: `HandleRequest(raw []byte) ([]byte, bool)` |
| `NewRouter()` | `pkg/mcp` | Stateless, race-safe JSON-RPC 2.0 + MCP router implementing `RequestHandler` |
| `ServeStdio` / `ServeStdioWithOptions` | `pkg/mcp` | Bounded `bufio.Reader` + `ReadSlice('\n')` loop with O(1) oversized drain and flush |
| `jiwa-cli mcp` | `cmd/jiwa-cli/main.go` | Zero-arg stdio MCP subcommand; fails closed on extra args |
| `MCPPayloadPolicy`, `MCPBridgeHandler` | `cmd/jiwa-wasm/mcp_bridge.go` | Host-testable stateless WASM bridge (`HandleRequest`, `Dispose`, `-32600`/`-32700`/`-32603`) |
| `globalThis.__jiwaMcp.handleMcpRequest` | `cmd/jiwa-wasm/main.go` | Mounted before `__jiwaCore`; O(1) CSP-safe length check; cleaned up in `dispose()` |

---

## 4. Prioritized User Stories (`US-1` – `US-4`)

| ID | Priority | Owning Domain | Summary |
| :--- | :--- | :--- | :--- |
| **US-1** | **P0** | `mcp-core-router` | Dispatch JSON-RPC 2.0 & MCP `2024-11-05` requests (`initialize`, `notifications/initialized`, `ping`, `tools/list`, `tools/call`) with strict two-tier errors |
| **US-2** | **P0** | `mcp-core-router` | Execute all 7 pure, stateless score tools over `pkg/core` with complete JSON schemas and zero HTML escaping |
| **US-3** | **P0** | `cli-mcp-stdio` | Serve newline-delimited JSON-RPC 2.0 via `jiwa-cli mcp` with `> 64 KiB` bounded framing and zero regressions on existing CLI commands |
| **US-4** | **P0** | `wasm-mcp-bridge` | Expose isolated `globalThis.__jiwaMcp.handleMcpRequest(jsonStr)` in `cmd/jiwa-wasm` with clean disposal and `< 2.5 MB` gzip budget |

---

## 5. Numbered Falsifiable Acceptance Criteria (`AC-1` – `AC-12`)

Every criterion below is strictly pass or fail and governs `qa-agent` (`03c-test-fixtures.md`) and `seit-agent` (`07-working-tool.md`).

- **AC-1 (US-1 — JSON-RPC 2.0 Framing, Polymorphic `id` & Notifications):** `pkg/mcp.Router.HandleRequest` accepts integer, string, and explicit `null` `id` values and echoes them verbatim; returns `(nil, false)` for omitted-`id` `notifications/initialized` and unknown `notifications/*`; rejects batch `[...]` arrays, non-object roots, `jsonrpc != "2.0"`, invalid `id` types (boolean, array, object), and notifications carrying `id` with `-32600`; rejects malformed or trailing JSON with `-32700`; and rejects unknown methods with `-32601`.
- **AC-2 (US-1 — MCP Discovery & Complete `inputSchema`):** `initialize` returns `protocolVersion: "2024-11-05"`, `capabilities.tools.listChanged: false`, and `serverInfo`; `ping` returns `{}`; and `tools/list` returns all 7 tools (`validate_score`, `lint_score`, `dispatch_commands`, `compile_playback`, `encode_rehearsal_link`, `import_musicxml`, `export_musicxml`) in deterministic order, each with a valid JSON Schema `inputSchema` (`additionalProperties: false` on top-level objects).
- **AC-3 (US-1 — Two-Tier Protocol vs. Domain Error Contract):** Unknown tool names, non-object `params` or `arguments`, unknown top-level argument keys, wrong JSON types (e.g., `score: null` or string), missing required fields, empty `commands: []`, `len(commands) > 1024`, negative `revision`, and mutual-exclusion violations (`pack`+`customJson`, `xml`+`mxlBase64`, neither) return JSON-RPC error `-32602`. Validly shaped calls rejected by `pkg/core/*` return `result: { content: [{ type: "text", text: "<DomainError JSON>" }], isError: true }`.
- **AC-4 (US-2 — 7-Tool Functional Parity & Zero HTML Escaping):** All 7 tools pass golden round-trip tests against `web/src/editor/adapters/demoAbideWithMe.json` (plus a v1.0 score and a real `.mxl` ZIP archive for `import_musicxml`), producing outputs matching `pkg/core/*` byte-for-byte. Raw wire JSON contains literal `&`, `<`, `>`, and `>=` (zero `\u0026`, `\u003c`, or `\u003e` escaping).
- **AC-5 (US-2 — Subtle Tool Invariants & Atomic Rollback):** `compile_playback` defaults `humanize` to `true` when omitted (matching explicit `true` and differing from `false`); `encode_rehearsal_link` rejects explicit `"rate": 0` and `"rate": 0.00001` with `ErrInvalidTempo` (`isError: true`); `dispatch_commands` rolls back atomically on mid-batch failure `[validCmd, invalidCmd]` with `command[1]:` context and executes nested `BatchCommand` items cleanly; and `import_musicxml` rejects oversized base64 before decoding, non-ZIP `mxlBase64`, and ZIP bytes inside `xml`.
- **AC-6 (US-3 — `jiwa-cli mcp` Arity & Zero CLI Regression):** `jiwa-cli mcp` exits `0` on empty stdin with empty stdout/stderr, and fails closed with exit `1`, empty stdout, and `DomainError{Code: ErrInvalidTarget}` on stderr when passed any extra argument (`extra`, `-`, `--`, `--port`). All 8 existing CLI subcommands retain 100% identical behavior on missing args and pass all existing tests in `cmd/jiwa-cli/main_test.go`.
- **AC-7 (US-3 — Large-Payload `> 64 KiB` Stdio Framing & Recovery):** `jiwa-cli mcp` and `pkg/mcp.ServeStdioWithOptions` successfully process single-line JSON-RPC requests strictly larger than `65,536` bytes (including `testdata/corpus/chamber/corelli-op3no1-grave.xml` at `> 100 KiB` inside `import_musicxml`), handle CRLF frames, skip blank lines, process a trailing frame without newline before EOF, emit `0` bytes for notifications, flush each response immediately over `io.Pipe()`, recover from oversized lines (`> maxBytes`) by draining to `\n` and emitting one `-32600` (`id: null`) without desyncing subsequent frames, and exit `1` on fatal stdout write errors.
- **AC-8 (US-4 — Host-Testable WASM MCP Bridge & Session Isolation):** `cmd/jiwa-wasm/mcp_bridge.go` compiles without `js && wasm` build tags and passes `go test -race -count=1 ./cmd/...`. `MCPBridgeHandler.HandleRequest` handles all 7 tools, returns `""` for notifications, `-32700` for empty/whitespace/malformed JSON, and `-32600` for oversized (`> MaxMCPMessageBytes`) or invalid non-string inputs. Executing `dispatch_commands` and `lint_score` through `MCPBridgeHandler` leaves `BridgeHandler`'s active score, `HistoryMeta`, and `activePack` byte-identical.
- **AC-9 (US-4 — WASM Global Export, Mount Order & Clean Disposal):** `cmd/jiwa-wasm/main.go` mounts `globalThis.__jiwaMcp` with `handleMcpRequest(jsonStr)` **before** `globalThis.__jiwaCore`, enforces O(1) CSP-safe length bounds via `objectCtor.Invoke(arg).Get("length").Int()` (guarding `undefined`, `null`, non-string, empty, and oversized inputs), deletes both `__jiwaMcp` and `__jiwaCore` and releases all `js.Func` handles inside `dispose()`, and returns deterministic JSON-RPC `-32603` on post-dispose `HandleRequest` calls without panicking.
- **AC-10 (Purity, Zero-Float & Race Safety):** `pkg/mcp/**` imports only Go stdlib and `pkg/core/{lint,musicxml,playback,score,session}`, introduces zero `float32`/`float64` tokens, makes zero modifications to `pkg/core/**` or `go.mod`, and passes concurrent race tests (`go test -race -count=1 ./pkg/core/... ./pkg/mcp/... ./cmd/...`).
- **AC-11 (WASM Gzip Budget & Dependency Hygiene):** `GOOS=js GOARCH=wasm go list -deps ./cmd/jiwa-wasm` links zero forbidden heavy stdlib packages (`regexp`, `net`, `net/http`, `crypto/*`, `text/template`, `html/template`, `compress/gzip`, `log/slog`, `flag`), and `GOOS=js GOARCH=wasm go build -ldflags="-s -w" -o web/public/jiwa-core.wasm ./cmd/jiwa-wasm` produces a `gzip -9` artifact strictly `< 2,621,440` bytes (`2.5 MB`).
- **AC-12 (Oracle Milestone & Charter Proof Gate):** `./scripts/goal-agent-mcp-oracle.sh` passes at least `4/7` checks (`BIZWF_ORACLE_METRIC >= 57.14`: `check:go-core-zero-regression`, `check:cli-mcp-stdio-jsonrpc`, `check:wasm-mcp-jsonrpc-bridge`, and `check:web-typecheck-and-unit-tests`), and every modified tracked file stays strictly inside Charter Allowed Paths (`pkg/mcp/**`, `cmd/**`, `docs/epics/**`) with zero edits to Forbidden or Protected Paths.

---

## 6. System Boundaries, NFRs & 12-Factor Constraints

### Option B Domain Ownership & 2-Wave Fan-Out

| Domain Slice | Wave | Owned Paths | Key Deliverables |
| :--- | :--- | :--- | :--- |
| **`mcp-core-router`** | 1 | `pkg/mcp/**` | Stdlib JSON-RPC 2.0 router, 7 tool handlers, `inputSchema` catalog, bounded `ServeStdio`, `-race` golden tests |
| **`cli-mcp-stdio`** | 2 | `cmd/jiwa-cli/{main,main_test}.go` | Two-stage CLI arity guard, `jiwa-cli mcp` subcommand, `> 64 KiB` framing and regression tests |
| **`wasm-mcp-bridge`** | 2 | `cmd/jiwa-wasm/{mcp_bridge,main,protocol_test}.go` | Host-testable `MCPBridgeHandler`, `MCPPayloadPolicy`, `__jiwaMcp` export, disposal and isolation tests |

### Non-Functional Requirements (NFRs)

| Category | Metric | Target | Hard Ceiling |
| :--- | :--- | :--- | :--- |
| **Oracle Gate** | Agent-MCP oracle progress | `4/7` (`57.14%`) | Zero regression on Checks 1, 3, 4, 5 |
| **WASM Size** | Stripped `gzip -9` binary | `~2.01 MiB` (`+10–25 KiB`) | `< 2.50 MiB` (`2,621,440` B) |
| **Frame Ceiling** | Max single JSON-RPC payload | `32 MiB` (`MaxMCPMessageBytes`) | O(1) drain on CLI; O(1) pre-copy reject on WASM |
| **Core Purity** | Edits to `pkg/core/**` and `go.mod` | `0` files changed | Strictly `0` edits; `0` `float64` in `pkg/mcp` |
| **Concurrency** | Race detector under parallel calls | `0` data races | `go test -race -count=1 ./pkg/core/... ./pkg/mcp/... ./cmd/...` |

### Build-vs-Buy & 12-Factor App Constraints

- **Build vs. Buy:** Implement JSON-RPC 2.0 framing, `inputSchema` definitions, and stdio transport directly in `pkg/mcp` using Go's already-linked standard library. Third-party Go MCP SDKs are ruled out because `go.mod` is a Protected Path, external dependencies risk breaching the `2.5 MB` WASM gzip budget, and the protocol surface required here is a compact, stateless 5-method router.
- **Stateless Processes & Adapter Isolation (12-Factor):** `pkg/mcp.Router` holds zero mutable state and performs zero disk, environment, or network I/O. Stdio stream I/O stays in `pkg/mcp/stdio.go` + `cmd/jiwa-cli/main.go`, and browser JS interop stays strictly inside `cmd/jiwa-wasm/main.go`.
- **Parity Across Transports (Dev/Prod Parity):** Both `jiwa-cli mcp` and `globalThis.__jiwaMcp.handleMcpRequest` invoke the exact same `pkg/mcp.Router.HandleRequest` and `MaxMCPMessageBytes` ceiling, guaranteeing identical tool schemas, error codes, and JSON output across local agents and browser WASM.

### Explicit Out-of-Scope Guardrails

- **Deferred to Epics 2–3:** `web/public/llms.txt`, `web/public/ai.json`, `README.md` agentic docs, Arrange-only BYO-Agent & BYOK Compose modal (`agent-bridge-btn`, `agent-copy-prompt-btn`, `agent-reply-input`, `agent-apply-btn`), Ghost-Note Diff & A/B Audition (`ghost-diff-accept-btn`, `ghost-diff-audition-btn`), Bar-Level Review overlay (`bar-review-badge`), and `web/e2e/agent-byo-and-review.spec.ts`.
- **Non-Goals:** Stateful/persistent MCP server sessions, HTTP/SSE network transports, authentication/proxy servers, or external Go module dependencies.
- **Strictly Untouched:** `pkg/core/**`, `go.mod`, `go.sum`, `scripts/goal-agent-mcp-oracle.sh`, `scripts/goal-verify.sh`, `testdata/corpus/**`, `docs/ontology.cue`, `.bizwf/goals/**`, `.github/workflows/**`, and `Makefile`.
