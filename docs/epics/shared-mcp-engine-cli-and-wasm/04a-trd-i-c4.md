# 04a. TRD I — C4 System Architecture & Cross-Domain Contracts (`shared-mcp-engine-cli-and-wasm`)

> **Epic:** `shared-mcp-engine-cli-and-wasm` (`jiwa` — Goal `agent-mcp-byo-and-review-ports`, Vertical Epic 1 of 3)  
> **Upstream Gates:** `01-destination-document.md` (`approved_by: goal-charter:agent-mcp-byo-and-review-ports`), `02b-epic-prd.md` (`approved_by: human`), `docs/ontology.cue`, `AGENTS.md`  
> **Owner:** `software-principal` | **Classification:** `dev_needed: true`, `fe_needed: false`, `state_diagram_needed: false`  
> **Bounded Domains:** `domains: [mcp-core-router, cli-mcp-stdio, wasm-mcp-bridge]`  
> **Execution Waves:** `domain_waves: [mcp-core-router:1, cli-mcp-stdio:2, wasm-mcp-bridge:2]`  
> **Architecture Standard Amendment (`04b`):** **Not required** — 100% compliant with `AGENTS.md` and frozen `docs/ontology.cue` (see Section 8).

---

## In Three Sentences

Local coding agents and browser tools cannot currently validate, lint, edit, or convert Jiwa scores through a standard protocol without brittle shell wrappers. This architecture adds one zero-dependency Go router in Wave 1 and mounts it identically over the command line and inside browser WebAssembly in Wave 2. Keeping the router stateless and outside the musical core preserves exact beat arithmetic, isolates interactive editor state, and leaves discovery files and UI extensions cleanly scoped to the next two epics.

## At-a-Glance Snapshot

| Dimension | Architectural Decision |
| :--- | :--- |
| **Bounded Domains & Waves** | Two waves: `mcp-core-router` (1), then parallel `cli-mcp-stdio` (2) and `wasm-mcp-bridge` (2) |
| **Ontology & Core Purity** | Zero edits to `pkg/core/**`, `go.mod`, or `docs/ontology.cue` (`186` files, `0` diagnostics) |
| **Shared Protocol Package** | Stdlib-only `pkg/mcp` implementing MCP `2024-11-05` JSON-RPC 2.0 and 7 pure score tools |
| **Payload & Framing Cap** | Shared `32 MiB` ceiling (`O(1)` stdio drain on CLI; `O(1)` pre-copy guard on WASM) |
| **WASM Size & Isolation** | Strictly under `2.5 MB` gzipped; `__jiwaMcp` isolated from mutable `__jiwaCore` session |
| **Goal Oracle Milestone** | Advance `./scripts/goal-agent-mcp-oracle.sh` from `2/7` (`28.57%`) to `4/7` (`57.14%`) |

---

## 1. Worked End-to-End Flow & Architectural Goals

Follow developer Maya's local coding assistant and an offline browser consumer through the exact same protocol path:

1. **Launch over stdio with zero flags:** Maya's agent spawns `jiwa-cli mcp` over stdin and stdout. The CLI two-stage guard routes `mcp` directly into the bounded reader without touching any existing subcommands.
2. **Handshake and discover tools:** The client sends `initialize` (`id: 1`), sends an `id`-free `notifications/initialized` notice (receiving zero bytes back), and calls `tools/list` (`id: 2`) to receive all seven tool definitions and strict JSON input schemas.
3. **Lint a large four-part hymn:** The client calls `lint_score` (`id: 3`) with the `53.4 KiB` *Abide With Me* score inline and `pack: "choral"`. The router validates the object, delegates to `lint.AnalyzeWithPack`, and returns one compact line with `isError: false` and `0` diagnostics.
4. **Apply an atomic edit safely:** The client calls `dispatch_commands` (`id: 4`) with two score commands. The router creates a fresh ephemeral session (`session.NewFromScore`), fails atomically if the second command overflows a bar, and returns `isError: true` carrying the exact `DomainError` payload.
5. **Run identically inside the browser:** In Epic 2, the web client passes the same JSON-RPC strings to `globalThis.__jiwaMcp.handleMcpRequest(jsonStr)`. It receives byte-identical results offline without touching the interactive editor's undo stack or active rule pack.

### Non-Negotiable Architectural Invariants

- **Strict pure-core isolation (`pkg/core/purity_test.go`, `docs/ontology.cue`):** Keep `pkg/core/**`, `go.mod`, `go.sum`, and `docs/ontology.cue` completely untouched. House the router in `pkg/mcp/**` outside `pkg/core/` with zero `float32`/`float64` tokens and zero third-party packages.
- **Byte-identical dual-transport parity:** Both `jiwa-cli mcp` and `globalThis.__jiwaMcp` delegate every JSON-RPC frame to `pkg/mcp.Router.HandleRequest` under the same `32 MiB` ceiling (`MaxMCPMessageBytes`), using one compact marshaler configured with `SetEscapeHTML(false)`.
- **Strict session isolation and unified teardown:** `MCPBridgeHandler` never reads or writes `BridgeHandler.session` or `BridgeHandler.rulePacks`. `cmd/jiwa-wasm/main.go` mounts `globalThis.__jiwaMcp` before `globalThis.__jiwaCore` and tears down both inside `dispose()`.
- **WASM binary budget (`< 2.5 MB` gzipped):** Reuse only already-linked Go standard library packages; never import `regexp`, `net`, `net/http`, `crypto/*`, `text/template`, `html/template`, `compress/gzip`, `log/slog`, or `flag`.
- **Charter path guardrails (hard proof gate):** Restrict tracked edits strictly to `pkg/mcp/**`, `cmd/**`, and `docs/epics/shared-mcp-engine-cli-and-wasm/**`. Never modify any forbidden or protected charter paths.

---

## 2. C4 Level 1 — System Context

In Vertical Epic 1 of `agent-mcp-byo-and-review-ports`, `jiwa` establishes a shared, stateless pure-Go MCP JSON-RPC 2.0 engine mounted identically over local CLI stdio and the browser WebAssembly bridge.

![C4 Level 1: System Context](./diagrams/04a-c4-context.excalidraw.svg)

*Canonical editable Excalidraw source: [04a-c4-context.excalidraw](./diagrams/04a-c4-context.excalidraw)*

### Context Actors & External Boundaries

| Actor or System | Type | Interaction Boundary |
| :--- | :--- | :--- |
| **Local AI Coding Agent** | Local Automation | Spawns `jiwa-cli mcp`; calls all 7 tools over newline-delimited stdio |
| **Browser BYO-Agent UI** | Epic 2–3 Consumer | Invokes `globalThis.__jiwaMcp.handleMcpRequest` offline without mutating editor state |
| **Choir & Ensemble Maintainer** | End User / CI | Uses all 8 existing `jiwa-cli` subcommands with zero behavior regressions |
| **jiwa Symbolic Core** | Frozen Dependency | Read-only pure Go packages (`score`, `session`, `lint`, `playback`, `musicxml`) |
| **OS Pipes & Browser WASM** | Runtime Host | Supplies `<= 32 MiB` stdio frames and CSP-safe JS strings |
| **Verification & Oracle Gates** | Quality Harness | Certifies Go race tests, `< 2.5 MB` gzipped WASM, and `4/7` oracle |

---

## 3. C4 Level 2 — Containers & Bounded Domains

This epic executes across **three bounded domains in two waves** (`domains: [mcp-core-router, cli-mcp-stdio, wasm-mcp-bridge]`, `domain_waves: [mcp-core-router:1, cli-mcp-stdio:2, wasm-mcp-bridge:2]`). Wave 1 merges the shared router onto `main`, unlocking parallel Wave 2 execution of the CLI stdio adapter and the WASM bridge.

![C4 Level 2: Container Architecture](./diagrams/04a-c4-containers.excalidraw.svg)

*Canonical editable Excalidraw source: [04a-c4-containers.excalidraw](./diagrams/04a-c4-containers.excalidraw)*

> **Layer-2 State Handoff Omission (`state_diagram_needed: false`):** `pkg/mcp` is a pure stateless request/response router (`JSON request -> JSON response`) with no cross-domain workflow lifecycle or persistent session state; WASM disposal is a single-step `active -> disposed` guard inside `cmd/jiwa-wasm`.

### Bounded Domain Ownership Matrix (Wave 1 -> Parallel Wave 2)

| Domain (Wave) | Exclusive Write Paths | Read-Only Dependencies | Must Never Touch |
| :--- | :--- | :--- | :--- |
| **`mcp-core-router` (Wave 1)** | `pkg/mcp/protocol.go`, `pkg/mcp/router.go`, `pkg/mcp/schemas.go`, `pkg/mcp/tools.go`, `pkg/mcp/stdio.go`, `pkg/mcp/*_test.go` | `pkg/core/{score,session,lint,playback,musicxml}`, `web/src/editor/adapters/demoAbideWithMe.json`, `testdata/corpus/**` | `pkg/core/**`, `cmd/**`, `web/**`, protected paths |
| **`cli-mcp-stdio` (Wave 2)** | `cmd/jiwa-cli/main.go`, `cmd/jiwa-cli/main_test.go` | Wave 1 `pkg/mcp` on `main`, `pkg/core/**` | `pkg/core/**`, `pkg/mcp/**`, `cmd/jiwa-wasm/**`, `web/**` |
| **`wasm-mcp-bridge` (Wave 2)** | `cmd/jiwa-wasm/mcp_bridge.go`, `cmd/jiwa-wasm/main.go`, `cmd/jiwa-wasm/protocol_test.go` | Wave 1 `pkg/mcp` on `main`, `cmd/jiwa-wasm/{protocol,rulepack_bridge}.go` | `pkg/core/**`, `pkg/mcp/**`, `cmd/jiwa-cli/**`, `web/**` |

### Rationale for 2-Wave Parallel Fan-Out

1. **Clean compile-time boundary:** Both `cli-mcp-stdio` and `wasm-mcp-bridge` import `pkg/mcp.NewRouter`, `pkg/mcp.RequestHandler`, `pkg/mcp.MaxMCPMessageBytes`, and `pkg/mcp.ServeStdio` from Wave 1. Holding Wave 2 until Wave 1 merges eliminates duplicate stubs and drift.
2. **Zero file overlap in Wave 2:** `cli-mcp-stdio` exclusively owns `cmd/jiwa-cli/*` while `wasm-mcp-bridge` exclusively owns `cmd/jiwa-wasm/*`, allowing both adapters to build, test, and merge cleanly in parallel.
3. **Direct oracle alignment:** Wave 1 locks down protocol semantics and golden tool parity; Wave 2A turns `check:cli-mcp-stdio-jsonrpc` green and Wave 2B turns `check:wasm-mcp-jsonrpc-bridge` green, bringing the oracle to `4/7` (`57.14%`).

---

## 4. Ontology Delta (`docs/ontology.cue` & `coding-ontology/v1`)

### Ontology Delta Summary: Zero Edits Now, Clean Post-Goal Onboarding

`docs/ontology.cue` is a **Protected Path** under the goal charter and currently validates cleanly (`186` checked files, `0` diagnostics). Placing the new package at `pkg/mcp/**` outside `pkg/core/` keeps `pkg/core/purity_test.go` (which strictly enforces the 8 declared packages inside `pkg/core/`) and `bizwf ontology check` 100% green with zero changes to `docs/ontology.cue`.

| Ontology Area | Current State (`docs/ontology.cue`) | Epic 1 Architectural Delta |
| :--- | :--- | :--- |
| **`pkg/core/**` (8 pure domains)** | `measure`, `note`, `score`, `session`, `playback`, `lint`, `dsl`, `musicxml` | Zero edits; read-only imports from `pkg/mcp` only |
| **`pkg/mcp/**` (new package)** | Not yet registered (charter freezes `docs/ontology.cue`) | Pure stdlib-only router outside `pkg/core/`; planned post-goal ontology registration (`allowed_imports: ["score", "session", "lint", "playback", "musicxml"]`, `pure: true` for router/tools) |
| **`cmd/jiwa-cli` & `cmd/jiwa-wasm`** | Outer transport adapters (outside ontology domains) | Thin adapters importing `pkg/mcp` without changing `web_*` domains |

### `coding-ontology/v1` Craft Alignment (`System` Tier)

- **Pure core vs. impure shell:** Keep JSON-RPC parsing, schema validation, and all seven tool executions 100% pure inside `pkg/mcp/{protocol,router,schemas,tools}.go` with zero `os`, `net`, or `syscall/js` imports. Isolate stream I/O inside `pkg/mcp/stdio.go` and `cmd/jiwa-cli/main.go`, and browser JS interop inside `cmd/jiwa-wasm/main.go`.
- **Deep modules & cognitive ceilings:** Split `pkg/mcp` into five focused files (`protocol.go`, `router.go`, `schemas.go`, `tools.go`, `stdio.go`), each strictly `<= 500` LOC, with helpers `<= 50` LOC, nesting `<= 3`, parameters `<= 4`, and flat guard clauses.
- **Consumer-owned ports (`ISP <= 4`):** Expose `RequestHandler` (`HandleRequest(raw []byte) ([]byte, bool)`) as a 1-method interface so `ServeStdio`, `MCPBridgeHandler`, and tests accept a narrow port while returning concrete types (`*Router`, `*MCPBridgeHandler`).
- **Parse-don't-validate at boundaries:** Decode raw wire JSON into strongly typed request value objects (`RequestID`, `ToolCallParams`, per-tool typed argument structs with `DisallowUnknownFields`) before dispatching to `pkg/core/*`.

---

## 5. Frozen Cross-Domain & Package Contracts

### 5.1 Wave 1 Domain: `mcp-core-router` (`pkg/mcp/**`)

#### A. Wire Protocol Types, Constants & ISP Port (`pkg/mcp/protocol.go`)

```go
package mcp

import "encoding/json"

const (
	ProtocolVersion     = "2024-11-05"
	ServerName          = "jiwa-mcp"
	ServerVersion       = "0.1.0"
	MaxMCPMessageBytes  = 32 << 20 // 33,554,432 bytes shared across CLI & WASM
	MaxDispatchCommands = 1024
	MaxMusicXMLBytes    = 32 << 20
	MaxMXLDecodedBytes  = 16 << 20

	CodeParseError     = -32700
	CodeInvalidRequest = -32600
	CodeMethodNotFound = -32601
	CodeInvalidParams  = -32602
	CodeInternalError  = -32603
)

// RequestHandler is the 1-method ISP port consumed by stdio and WASM adapters.
type RequestHandler interface {
	HandleRequest(raw []byte) (resp []byte, emit bool)
}

// RequestID distinguishes omitted id (notification) from explicit JSON null.
type RequestID struct {
	Raw     json.RawMessage
	Present bool
}
```

- **Polymorphic `RequestID` validation:** `RequestID.UnmarshalJSON` always sets `Present = true`. Valid `Raw` values are JSON strings, finite JSON numbers (rejecting NaN/Infinity), or literal `null`. Booleans, arrays, and objects return `-32600 Invalid Request`.
- **Single-object framing & notification rules:**
  - Reject malformed JSON or trailing tokens after the first JSON value with `-32700 Parse error` (`id: null`).
  - Reject JSON arrays (batches), primitives, `jsonrpc != "2.0"`, or empty `method` with `-32600 Invalid Request`.
  - When `!id.Present`, treat the frame as a notification and return `(nil, false)` (covering `notifications/initialized`, unknown `notifications/*`, and `id`-less unknown methods).
  - When `id.Present` on any `notifications/*` method, reject with `-32600 Invalid Request` echoing `id`.
- **Single compact marshaler:** Every JSON response in `pkg/mcp` uses one helper backed by `json.NewEncoder` with `SetEscapeHTML(false)` and trailing `\n` stripped, preserving verbatim `&`, `<`, `>`, and `>=`.

#### B. Stateless Router & Two-Tier Error Contract (`pkg/mcp/router.go`)

```go
type Router struct {
	// Immutable registry and tool map; safe for concurrent HandleRequest calls.
}

func NewRouter() *Router
func (r *Router) HandleRequest(raw []byte) (resp []byte, emit bool)
```

| Method | Kind | Params Contract | Deterministic Result |
| :--- | :--- | :--- | :--- |
| **`initialize`** | Request | Optional object (`protocolVersion?`, `capabilities?`, `clientInfo?`) | `{ "protocolVersion": "2024-11-05", "capabilities": { "tools": { "listChanged": false } }, "serverInfo": { "name": "jiwa-mcp", "version": "0.1.0" } }` |
| **`notifications/initialized`** | Notification | Optional object; must omit `id` | `(nil, false)` — zero bytes on stdio, `""` in WASM |
| **`ping`** | Request | Optional empty object | `{}` |
| **`tools/list`** | Request | Optional `{ cursor? }` object | `{ "tools": [ ...7 ToolDefinitions in canonical order... ] }` |
| **`tools/call`** | Request | `{ "name": string, "arguments"?: object, "_meta"?: object }` | `{ "content": [{ "type": "text", "text": "<JSON>" }], "isError": bool }` |

- **Stateless dispatch:** Do not gate `tools/list` or `tools/call` behind prior `initialize` state so stateless browser WASM calls and standalone test calls succeed directly.
- **Tier 1 — JSON-RPC Protocol Errors (`error` object):** Return `-32601` for unknown methods; return `-32602` for unknown tool names, non-object `params` or `arguments`, unknown top-level argument keys (`DisallowUnknownFields`), wrong field types, missing required fields, empty `commands: []`, `len(commands) > 1024`, negative `revision`, or mutual-exclusion violations (`pack` with `customJson`, `xml` with `mxlBase64`, or neither). Wrap tool execution in a defensive `recover()` returning `-32603`.
- **Tier 2 — Tool Domain Errors (`result.isError: true`):** When arguments match `inputSchema` but `pkg/core/*` rejects the musical payload, return a JSON-RPC `result` containing `content: [{ "type": "text", "text": "<compact DomainError JSON>" }]` and `"isError": true`. Always emit explicit `"isError": false` on tool success.

#### C. Canonical Tool Schemas & Stateless Tool Adapters (`pkg/mcp/schemas.go`, `pkg/mcp/tools.go`)

Every tool definition in `tools/list` carries `name`, `description`, and complete JSON Schema `inputSchema` (`type: "object"`, `properties`, `required`, `additionalProperties: false` on top-level argument objects) in fixed canonical order:

| # | Tool Name | Input Arguments (`inputSchema`) | Output & Domain Invariants |
| :--- | :--- | :--- | :--- |
| 1 | **`validate_score`** | Req: `score` (object) | Decodes inline `score` via `score.DecodeJSON` (auto-upgrading v1.0 to v2.0); returns `valid`, `schemaVersion`, `title`, `composer`, `partCount`, `measureCount`, `tempoBpm`, `timeSignature`, `keySignature`, `parts` |
| 2 | **`lint_score`** | Req: `score` (object); Opt XOR: `pack` (string, default `"choral"`) or `customJson` (string) | Resolves built-in pack via `DefaultRulePackRegistry()` or `ParseRulePackJSON`; runs `AnalyzeWithPack`; returns `packId`, `packName`, `builtIn`, `diagnosticCount`, non-nil `diagnostics: []` |
| 3 | **`dispatch_commands`** | Req: `score` (object), `commands` (array `1..1024` objects); Opt: `pack` (string, default `"choral"`) | Pre-decodes via `score.UnmarshalCommand`; executes sequentially on fresh `session.NewFromScore(s)` with atomic rollback; returns updated v2.0 `score`, `changed`, `appliedCount`, `affectedMeasureIds`, `createdEventIds`, and `diagnostics` |
| 4 | **`compile_playback`** | Req: `score` (object); Opt: `humanize` (`*bool`, default `true`), `revision` (`int >= 0`) | Calls `DefaultPlaybackCompiler.Compile` and `playback.MarshalPlan`; omitted or `null` `humanize` defaults to `true` |
| 5 | **`encode_rehearsal_link`** | Req: `score` (object); Opt: `mode`, `focus`, `loop` (`{startBar, endBar}`), `rate` (JSON number `0.5..1.25`) | Parses explicit `rate` via `RehearsalLinkParams.UnmarshalJSON` (zero `float64`); rejects explicit `"rate": 0` or sub-bps decimals failing `5000 <= RateBps <= 12500` with `ErrInvalidTempo` (`isError: true`); returns `score.RehearsalLinkEncodeResult` |
| 6 | **`import_musicxml`** | Req XOR: `xml` (string `<= 32 MiB`) or `mxlBase64` (string, decoded `<= 16 MiB`) | Rejects ZIP magic (`PK\x03\x04`) inside `xml`; checks `base64.StdEncoding.DecodedLen` before decoding `mxlBase64` and requires ZIP magic after decode (`ErrUnsupportedMusicXML`); returns `musicxml.ImportResult` with sorted `warnings` |
| 7 | **`export_musicxml`** | Req: `score` (object) | Calls `MusicXMLCodec.Export(s)`; returns `{ "xml": "<score-partwise ...>", "byteLength": int }` with zero HTML escaping |

- **Atomic `dispatch_commands` rollback:** Execute each pre-decoded command sequentially on a fresh `session.NewFromScore(s)` (avoiding `BatchCommand` nesting caps). On failure at index `i`, discard the temporary session and return `isError: true` with `command[i]: ` prefixed to `DomainError.Message` while preserving `Code` and `Overflow`.
- **Nullable optional fields:** Across all tools, passing JSON `null` for an optional field is treated as omitted, whereas passing `null` for a required field or passing a mismatched JSON type returns `-32602`.

#### D. Bounded O(1)-Drain Stdio Framing (`pkg/mcp/stdio.go`)

```go
type StdioOptions struct {
	MaxMessageBytes int // defaults to MaxMCPMessageBytes (32 MiB) when <= 0
}

func ServeStdio(in io.Reader, out io.Writer, handler RequestHandler) error
func ServeStdioWithOptions(in io.Reader, out io.Writer, handler RequestHandler, opts StdioOptions) error
```

- **Reader and writer mechanics:** Wrap `in` in `bufio.ReaderSize(in, 64*1024)` and `out` in `bufio.Writer`. Read line chunks via `ReadSlice('\n')`, accumulating up to `MaxMessageBytes` bytes (excluding trailing `\r\n` or `\n`).
- **O(1) oversized drain without stream desync:** As soon as accumulated bytes exceed `MaxMessageBytes`, release the slice, drain remaining bytes with `ReadSlice('\n')` until `\n` or `io.EOF`, emit one `-32600` (`id: null`) JSON-RPC error line, flush `out`, and continue reading the next line.
- **Line hygiene & flushing:** Silently skip blank or whitespace-only lines; strip `\r\n` cleanly even when `\r` and `\n` split across buffer reads; process a final non-empty frame lacking trailing `\n` before `io.EOF`; write zero bytes when `emit == false`; flush `bufio.Writer` after every emitted line so interactive pipes never deadlock. Return `nil` on clean `io.EOF` and propagate fatal read/write I/O errors.

---

### 5.2 Wave 2A Domain: `cli-mcp-stdio` (`cmd/jiwa-cli/{main,main_test}.go`)

- **Two-stage CLI arity guard (`cmd/jiwa-cli/main.go`):**
  1. Replace the top-level `if len(args) < 2` check with `if len(args) < 1`, updating the usage string to include `mcp`.
  2. Immediately branch on `if args[0] == "mcp"` and call `runMCP(args[1:], stdin, stdout, stderr)` before enforcing `if len(args) < 2` for the existing 8 subcommands (`validate`, `replay`, `compile-playback`, `lint`, `import-xml`, `export-xml`, `encode-link`, `decode-link`).
- **Fail-closed `runMCP` adapter:**
  - If `len(args) > 0` (any extra positional argument or flag such as `extra`, `-`, `--`, or `--port`), write `DomainError{Code: ErrInvalidTarget}` to `stderr`, write zero bytes to `stdout`, and return exit code `1`.
  - Otherwise call `mcp.ServeStdio(stdin, stdout, mcp.NewRouter())`. On `nil` error (clean EOF), return `0`; on fatal I/O error, write `DomainError` to `stderr` and return `1`.
  - Never print startup banners, debug messages, or domain errors to `stdout`.

---

### 5.3 Wave 2B Domain: `wasm-mcp-bridge` (`cmd/jiwa-wasm/{mcp_bridge,main,protocol_test}.go`)

#### A. Host-Testable Bridge (`cmd/jiwa-wasm/mcp_bridge.go` — zero build tags)

```go
package main

type MCPPayloadPolicy struct {
	MaxBytes int // defaults to mcp.MaxMCPMessageBytes (32 MiB)
}

func DefaultMCPPayloadPolicy() MCPPayloadPolicy
func (p MCPPayloadPolicy) ValidateLength(n int) error

type MCPBridgeHandler struct {
	// Protected by sync.RWMutex; owns immutable mcp.RequestHandler + MCPPayloadPolicy + disposed flag.
}

func NewMCPBridgeHandler() *MCPBridgeHandler
func (h *MCPBridgeHandler) HandleRequest(raw string) string
func (h *MCPBridgeHandler) Dispose()
func (h *MCPBridgeHandler) IsDisposed() bool
```

- **Stateless isolation:** `MCPBridgeHandler` holds no pointer to `BridgeHandler`, `session.Session`, or `RulePackSessionState`. Running `dispatch_commands` or `lint_score` via `MCPBridgeHandler` never alters the interactive editor's score, revision, undo stack, or active rule pack.
- **Deterministic JS-boundary responses:**
  - Disposed handler -> compact JSON-RPC `-32603` error (`id: null`, `"mcp wasm bridge disposed"`), never panics.
  - Payload exceeding `MaxBytes` -> compact JSON-RPC `-32600` error (`id: null`).
  - Empty or whitespace-only string -> compact JSON-RPC `-32700` error (`id: null`).
  - Valid notification (`emit == false`) -> `""` (empty string).
  - Valid request -> compact JSON-RPC response string with `SetEscapeHTML(false)`.

#### B. JS Global Mount Order, CSP-Safe Bounds & Disposal (`cmd/jiwa-wasm/main.go`)

- **Race-free mount order:** Instantiate `mcpHandler := NewMCPBridgeHandler()`, create `mcpBridge := objectCtor.New()`, register `handleMcpRequest` via the existing `register(...)` helper, and call `js.Global().Set("__jiwaMcp", mcpBridge)` **before** `js.Global().Set("__jiwaCore", bridge)` so `BrowserWasmLoader` polling `__jiwaCore` always observes `__jiwaMcp` already mounted.
- **O(1) CSP-safe argument extraction:** Inside `handleMcpRequest`:
  1. Guard `mcpHandler == nil || mcpHandler.IsDisposed()` first, returning the deterministic `-32603` JSON-RPC string.
  2. Reject missing args, `undefined`, `null`, or non-string JS values (`args[0].Type() != js.TypeString`) with a compact `-32600` JSON-RPC error string.
  3. Read UTF-16 code-unit length in `O(1)` via `objectCtor.Invoke(args[0]).Get("length").Int()` before copying into Go memory; reject oversized inputs with `-32600`.
  4. Copy `raw := args[0].String()` and delegate to `mcpHandler.HandleRequest(raw)` (which re-checks UTF-8 `len(raw)` against `MaxBytes`).
- **Unified cleanup inside `dispose()`:** Inside `disposeOnce.Do`, call `mcpHandler.Dispose()`, set `mcpHandler = nil`, delete `globalThis.__jiwaMcp` alongside `globalThis.__jiwaCore`, and release all registered `js.Func` handles (including `handleMcpRequest`).

---

## 6. Performance Envelopes & Ordered Verification Gates

### System Envelopes

| Metric or Gate | Target | Hard Ceiling | PRD Link |
| :--- | :---: | :---: | :--- |
| **Goal Oracle Progress** | `4/7` (`57.14%`) | Zero regression on Checks 1, 3, 4, 5 | `AC-12` |
| **WASM Gzip Size** | `~2.01 MiB` (`+10–25 KiB`) | `< 2.50 MiB` (`2,621,440` B) | `AC-11` |
| **Single Frame Ceiling** | `32 MiB` (`MaxMCPMessageBytes`) | `O(1)` CLI drain; `O(1)` WASM pre-copy reject | `AC-7`, `AC-9` |
| **Core & Float Purity** | `0` core edits, `0` floats | Strictly `0` edits to `pkg/core/**` and `go.mod` | `AC-10` |
| **Concurrency Safety** | `0` data races | `go test -race -count=1 ./pkg/core/... ./pkg/mcp/... ./cmd/...` | `AC-10` |

### Ordered Verification Sequence (Wave 1 -> Parallel Wave 2 -> Stage 7)

1. **Wave 1 Gate (`mcp-core-router`, `AC-1`–`AC-5`, `AC-7`, `AC-10`):**
   - `go test -race -count=1 ./pkg/core/... ./pkg/mcp/...` passes covering polymorphic `id`, silent notifications, two-tier errors, all 7 tools against *Abide With Me* + v1.0 + `.mxl`, zero HTML escaping, atomic rollback, `> 64 KiB` frames (`corelli-op3no1-grave.xml`), oversized `O(1)` drain recovery, and concurrent router calls.
   - Static check verifies zero `float32`/`float64` in `pkg/mcp/**` and zero forbidden heavy stdlib imports.
2. **Wave 2A Gate (`cli-mcp-stdio`, `AC-6`–`AC-7`, `AC-10` — runs after Wave 1 merges):**
   - `go test -race -count=1 ./cmd/jiwa-cli/...` passes covering `jiwa-cli mcp` zero-arg EOF, fail-closed extra args, `> 64 KiB` stdio round-trips, `io.Pipe()` interactive flush, and 100% zero regression on all 8 existing subcommands.
3. **Wave 2B Gate (`wasm-mcp-bridge`, `AC-8`–`AC-11` — runs in parallel with Wave 2A after Wave 1 merges):**
   - `go test -race -count=1 ./cmd/jiwa-wasm/...` passes covering `MCPBridgeHandler`, session isolation from `BridgeHandler`, disposal `-32603` contract, and payload bounds.
   - `GOOS=js GOARCH=wasm go list -deps ./cmd/jiwa-wasm` confirms zero forbidden heavy stdlib packages, and `GOOS=js GOARCH=wasm go build -ldflags="-s -w" -o web/public/jiwa-core.wasm ./cmd/jiwa-wasm` compresses strictly below `2,621,440` bytes (`gzip -9`).
4. **Final Epic Certification Gate (Stage 7, `AC-12`):**
   - `go test -race -count=1 ./pkg/core/... ./pkg/mcp/... ./cmd/...`, `bizwf ontology check --json`, and `./scripts/goal-agent-mcp-oracle.sh` pass `>= 4/7` checks (`BIZWF_ORACLE_METRIC >= 57.14`) with every tracked file strictly inside Charter Allowed Paths.

---

## 7. 12-Factor App & 12-Factor Agent Enforcement

| Factor | System-Level Enforcement in `shared-mcp-engine-cli-and-wasm` |
| :--- | :--- |
| **Codebase & Dependencies (I, II)** | Single monorepo; zero third-party Go modules (`go.mod` untouched; stdlib JSON/base64/bufio only) |
| **Backing Services & Config (III, IV)** | Zero network sockets, credentials, or background daemons; operates purely on local pipes and browser memory |
| **Stateless Processes (VI)** | `pkg/mcp.Router` holds zero mutable state; `dispatch_commands` uses an ephemeral local `session.Session` |
| **Port Binding & Disposability (VII, IX)** | Clean `EOF` exit (`0`) on `jiwa-cli mcp`; idempotent `dispose()` freeing `js.Func` handles and globals in WASM |
| **Dev/Prod & Transport Parity (X)** | Identical `pkg/mcp.Router`, `MaxMCPMessageBytes`, and `SetEscapeHTML(false)` output across CLI and WASM |
| **Deterministic Agent Contracts (XI)** | Complete JSON Schema `inputSchema` per tool, explicit `isError`, typed `DomainError` JSON, silent notifications |

---

## 8. `AGENTS.md` Architecture Standards Audit (No `04b` Required)

| `AGENTS.md` Standard | Status | Architectural Compliance Evidence |
| :--- | :---: | :--- |
| **1.1 Pure Go Core (`pkg/core`)** | **PASS** | Zero modifications to `pkg/core/**`; `pkg/mcp` stays outside `pkg/core/`, stdlib-only, zero `float64`, dual-target CLI + WASM |
| **1.2 TypeScript Web UI (`web/`)** | **PASS** | Zero edits to `web/src/**`; browser `__jiwaMcp` exposes strictly stateless tool execution without mutating AST directly |
| **1.3 Delegated Engraving & Hashing** | **PASS** | Zero custom engraving or *notasi angka* footprint; `?v=<sha256>` asset hashing untouched |
| **2. Clean Repo & Spec Conventions** | **PASS** | Plain Markdown under `docs/epics/shared-mcp-engine-cli-and-wasm/` with paired Excalidraw v2 scenes and zero YAML frontmatter |
| **3. Deterministic Verification Gates** | **PASS** | Go `-race` tests across core/mcp/cmd, `< 2.5 MB` gzipped WASM check, `bizwf ontology check`, and `4/7` oracle certification |

**Determination:** Zero repository architecture standards require amendment; **`04b-arch-amendment.md` is intentionally omitted**.

---

## 9. Bounded Domain Handoff Brief for Stage 4 (`tech-lead-domain`)

Upon sign-off of `04a-trd-i-c4.md`, Stage 4 executes **two waves (Wave 1, then Wave 2A and Wave 2B in parallel)**:

1. **Wave 1 — `domains/mcp-core-router/` (`pkg/mcp/{protocol,router,schemas,tools,stdio}.go` & `*_test.go`):**
   - Implement `RequestHandler`, `RequestID{Raw, Present}`, `MaxMCPMessageBytes` (`32 MiB`), compact `SetEscapeHTML(false)` marshaling, and stateless `NewRouter()` supporting `initialize`, `notifications/initialized`, `ping`, `tools/list`, and `tools/call` with strict two-tier protocol vs. tool `isError` semantics.
   - Implement complete `inputSchema` definitions and pure handlers for all 7 tools (`validate_score`, `lint_score`, `dispatch_commands`, `compile_playback`, `encode_rehearsal_link`, `import_musicxml`, `export_musicxml`), honoring `*bool` default `humanize: true`, zero-rate guard (`5000..12500` bps), atomic `session.NewFromScore` rollback with `command[i]: ` prefix, and `import_musicxml` XOR + pre-decode `16 MiB` base64 bounds.
   - Implement bounded `ServeStdio` / `ServeStdioWithOptions` using `bufio.ReaderSize` + `ReadSlice('\n')` with `O(1)` oversized drain recovery and per-line flush; verify `go test -race -count=1 ./pkg/core/... ./pkg/mcp/...`, zero `float32`/`float64`, and zero forbidden heavy stdlib imports.
2. **Wave 2A — `domains/cli-mcp-stdio/` (`cmd/jiwa-cli/{main,main_test}.go` — begins after Wave 1 merges onto `main`):**
   - Refactor `run()` to a two-stage arity guard (`len(args) < 1`, route `mcp` before `len(args) < 2`), fail closed (`ErrInvalidTarget`, exit `1`) on any extra args to `jiwa-cli mcp`, delegate stdio framing to `pkg/mcp.ServeStdio`, and certify `go test -race -count=1 ./cmd/jiwa-cli/...` with `> 64 KiB` frames and zero regressions across all 8 existing CLI subcommands.
3. **Wave 2B — `domains/wasm-mcp-bridge/` (`cmd/jiwa-wasm/{mcp_bridge,main,protocol_test}.go` — runs in parallel with Wave 2A after Wave 1 merges onto `main`):**
   - Add build-tag-free `MCPPayloadPolicy` and `sync.RWMutex`-guarded `MCPBridgeHandler` (`HandleRequest`, `Dispose`, `IsDisposed`), completely isolated from `BridgeHandler.session` and `BridgeHandler.rulePacks`.
   - Wire `globalThis.__jiwaMcp.handleMcpRequest(jsonStr)` in `cmd/jiwa-wasm/main.go` **before** `globalThis.__jiwaCore`, using `objectCtor.Invoke(arg).Get("length").Int()` `O(1)` length checks and unified cleanup inside `dispose()`, and certify `go test -race -count=1 ./cmd/...`, zero forbidden stdlib deps, `< 2.5 MB` gzipped `jiwa-core.wasm`, and `./scripts/goal-agent-mcp-oracle.sh` (`>= 4/7`, `57.14%`).
