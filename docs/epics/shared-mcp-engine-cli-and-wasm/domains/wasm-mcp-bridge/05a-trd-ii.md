# 05a. TRD II — Domain & Essential Complexity Design (`wasm-mcp-bridge`)

> **Epic:** `shared-mcp-engine-cli-and-wasm` (`jiwa` — Goal `agent-mcp-byo-and-review-ports`, Vertical Epic 1 of 3)  
> **Bounded Domain:** `wasm-mcp-bridge` (Wave 2B of 2; depends on Wave 1 `mcp-core-router` merged on `main`; executes in parallel with Wave 2A `cli-mcp-stdio`)  
> **Upstream Gates Verified:** `01-destination-document.md` (`approved_by: goal-charter:agent-mcp-byo-and-review-ports`), `02b-epic-prd.md` (`approved_by: human`, PR #90 merged), `03c-test-fixtures.md` (`approved_by: qa-agent`), `04a-trd-i-c4.md` (`approved_by: goal-charter:agent-mcp-byo-and-review-ports`; `04b-arch-amendment.md` not required)  
> **Owner:** `tech-lead-domain` (`wasm-mcp-bridge`)  
> **State Diagram:** `state_diagram_needed: false` *(explicit opt-out matching `01`, `02b`, and `04a`: all MCP requests are stateless pure projections delegated to `pkg/mcp.RequestHandler`, and bridge teardown is a single-step idempotent `active -> disposed` guard)*  
> **Ontology Law:** `docs/ontology.cue` (frozen, read-only — `186` checked files, `0` diagnostics; `cmd/jiwa-wasm` is an outer browser-WASM transport adapter outside `pkg/core/*` and `web/src/*`)  
> **Exclusive Write Scope:** `cmd/jiwa-wasm/mcp_bridge.go` *(new)*, `cmd/jiwa-wasm/main.go` *(modify)*, `cmd/jiwa-wasm/protocol_test.go` *(modify)*  
> **Frozen / Forbidden Paths:** `pkg/core/**`, `pkg/mcp/**` *(Wave 1)*, `cmd/jiwa-cli/**` *(Wave 2A)*, `cmd/jiwa-wasm/protocol.go`, `cmd/jiwa-wasm/rulepack_bridge.go`, `web/**`, `docs/ontology.cue`, `testdata/corpus/**`, `scripts/goal-agent-mcp-oracle.sh`, `scripts/goal-verify.sh`, `.bizwf/goals/**`, `.github/workflows/**`, `Makefile`, `go.mod`, `go.sum`

---

## In Three Sentences

Once Wave 1 lands the stateless pure-Go router in `pkg/mcp`, the browser WebAssembly binary (`cmd/jiwa-wasm`) still exposes only the mutable interactive editor bridge (`globalThis.__jiwaCore`) with no isolated JSON-RPC 2.0 entrypoint for browser-side agent workflows. This design adds a build-tag-free, concurrency-safe `MCPBridgeHandler` and `32 MiB` `MCPPayloadPolicy` in `cmd/jiwa-wasm/mcp_bridge.go`, mounts `globalThis.__jiwaMcp.handleMcpRequest(jsonStr)` strictly before `globalThis.__jiwaCore` in `cmd/jiwa-wasm/main.go` with CSP-safe O(1) pre-copy length guards, and tears down both globals and all `js.Func` handles atomically inside `dispose()`. Completing Wave 2B turns `check:wasm-mcp-jsonrpc-bridge` green while keeping `jiwa-core.wasm` strictly under `2.5 MB` gzipped and leaving interactive editor state 100% untouched.

| Dimension | Domain Design Decision |
| :--- | :--- |
| **Host Testability** | Zero `js && wasm` build tag on `cmd/jiwa-wasm/mcp_bridge.go`; all protocol/isolation/disposal paths run under `go test -race` |
| **Session Isolation** | `MCPBridgeHandler` holds zero references to `BridgeHandler`, `session.Session`, or `RulePackSessionState` |
| **Payload Ceiling** | Shared `32 MiB` (`mcp.MaxMCPMessageBytes`) enforced in O(1) via `Object(arg).length` before Go heap copy + UTF-8 check after copy |
| **Race-Free Mount Order** | `js.Global().Set("__jiwaMcp", mcpBridge)` executes strictly before `js.Global().Set("__jiwaCore", bridge)` |
| **Unified Disposal** | `disposeOnce.Do` calls `mcpHandler.Dispose()`, deletes `__jiwaMcp` and `__jiwaCore`, and releases every `js.Func` |
| **WASM Size Budget** | Stdlib only (`encoding/json`, `errors`, `fmt`, `strings`, `sync`, `syscall/js`); zero heavy stdlib imports; `gzip -9 < 2,621,440` B |
| **State Diagram** | `state_diagram_needed: false` (stateless request router + single-step `active -> disposed` lifecycle guard) |

---

## 1. First-Principles Domain Invariants

Before naming `syscall/js` or browser globals, `wasm-mcp-bridge` is governed by **eight irreducible domain truths** across one tiny lifecycle state machine and one pure request-handling projection:

```text
Lifecycle State Space:
  State ∈ { Active(handler: RequestHandler, policy: MCPPayloadPolicy), Disposed }

Transitions (State_t × Command -> State_{t+1} × Output):
  HandleRequest(raw):
    Disposed                  × raw                      -> (Disposed, ErrorJSON(-32603, id:null, "mcp wasm bridge disposed"))
    Active(h, p)              × raw (len(raw) > p.Max)   -> (Active(h, p), ErrorJSON(-32600, id:null, payload limit))
    Active(h, p)              × raw (blank / whitespace) -> (Active(h, p), ErrorJSON(-32700, id:null, parse error))
    Active(h, p)              × raw (notification)       -> (Active(h, p), "")
    Active(h, p)              × raw (request)            -> (Active(h, p), string(h.HandleRequest([]byte(raw))))

  Dispose():
    Active(_, _)              × Dispose                  -> (Disposed, ())
    Disposed                  × Dispose                  -> (Disposed, ())   [idempotent]

  JS-Boundary Pre-Guard (before Go heap copy):
    Disposed                                             -> ErrorJSON(-32603, id:null, "mcp wasm bridge disposed")
    missing | undefined | null | non-string              -> ErrorJSON(-32600, id:null, invalid argument)
    UTF-16 length > policy.Max()                         -> ErrorJSON(-32600, id:null, payload limit)  [O(1), zero copy]
```

### 1.1 Irreducible Domain Truths

1. **Strict Stateless Isolation from Interactive Editor (`AC-8`):**
   - `MCPBridgeHandler` MUST hold **zero** references to `BridgeHandler`, `*session.Session`, or `*RulePackSessionState`.
   - `cmd/jiwa-wasm/protocol.go` and `cmd/jiwa-wasm/rulepack_bridge.go` remain **unmodified** in Wave 2B, structurally guaranteeing that invoking `dispatch_commands`, `lint_score`, or any other MCP tool through `MCPBridgeHandler` leaves `BridgeHandler`'s active score, `HistoryMeta`, undo/redo stack, and `activePack` byte-identical.

2. **Host-Testable Pure Bridge Separation (`AC-8`):**
   - `cmd/jiwa-wasm/mcp_bridge.go` MUST contain **no** `//go:build js && wasm` build tag and **no** `syscall/js` import so `go test -race -count=1 ./cmd/jiwa-wasm/...` compiles and exercises every validation, tool parity, session isolation, concurrency, and disposal invariant directly on the host OS.

3. **Exact JSON-RPC 2.0 Error Classification at the WASM Boundary (`AC-8`, `AC-9`):**
   - Every bridge-synthesized error MUST be a single compact JSON-RPC 2.0 object serialized with `SetEscapeHTML(false)` (via existing `marshalCompact`) and explicit `"id":null`:
     - Disposed bridge (`mcpHandler == nil || mcpHandler.IsDisposed()`) -> **`-32603`** (`mcp.CodeInternalError`, message `"mcp wasm bridge disposed"`), never panics.
     - Missing argument, `undefined`, `null`, non-string JS value, or payload exceeding `MaxBytes` (`32 MiB`) -> **`-32600`** (`mcp.CodeInvalidRequest`).
     - Empty or whitespace-only string (`""`, `"   \t\n"`) or malformed JSON -> **`-32700`** (`mcp.CodeParseError`).
   - Valid JSON-RPC notifications (`emit == false` from `pkg/mcp.RequestHandler`) MUST return the empty string `""` (never `"null"` or `"{}"`).
   - Valid JSON-RPC requests MUST return the exact compact byte output of `pkg/mcp.Router.HandleRequest` verbatim (preserving literal `&`, `<`, `>`, and `>=`, guaranteeing byte-identical parity with `jiwa-cli mcp`).

4. **Sound O(1) Pre-Copy UTF-16 Length Bound Under Strict CSP (`AC-9`):**
   - In `syscall/js`, calling `Value.Length()` or `Value.Get("length")` on a primitive JS string panics, and calling `args[0].String()` on a hostile 200 MiB string allocates unbounded Go heap memory.
   - `cmd/jiwa-wasm/main.go` MUST first guard disposal and `args[0].Type() == js.TypeString`, then inspect UTF-16 code-unit length in O(1) via `objectCtor.Invoke(arg).Get("length").Int()` (CSP-safe, matching `extractImportBytes` and `extractBoundedString`).
   - **Soundness proof:** For every valid Unicode string, every UTF-16 code unit encodes to `>= 1` UTF-8 byte (BMP U+0000..U+007F is 1:1; BMP U+0080..U+FFFF is 1->2..3 bytes; astral surrogate pairs are 2->4 bytes), so `utf16Len <= len(utf8Bytes)` always holds. Rejecting `utf16Len > MaxBytes` before `arg.String()` therefore produces **zero false positives** on valid `<= 32 MiB` payloads while blocking oversized allocations in O(1); re-checking `len(raw) > MaxBytes` after copy catches multi-byte UTF-8 payloads whose UTF-16 length is `<= 32 MiB` but UTF-8 byte length exceeds `32 MiB`.
   - `MCPPayloadPolicy.ValidateLength(0)` MUST return `nil` (rejecting only `n < 0 || n > maxBytes`) so `""` reaches `HandleRequest` and is classified as `-32700` Parse Error rather than `-32600` Invalid Request.

5. **Race-Free Global Mount Order (`AC-9`):**
   - `BrowserWasmLoader.awaitGlobalBridgeReady()` (`web/src/core-client/wasmLoader.ts:179`) polls exclusively for `globalThis.__jiwaCore`.
   - `cmd/jiwa-wasm/main.go` MUST execute `js.Global().Set("__jiwaMcp", mcpBridge)` strictly **before** `js.Global().Set("__jiwaCore", bridge)` so any browser caller observing `__jiwaCore` ready is guaranteed to see `__jiwaMcp.handleMcpRequest` already mounted.

6. **Concurrency-Safe Idempotent Disposal & Zero `js.Func` Leaks (`AC-9`, `AC-10`):**
   - `MCPBridgeHandler` guards `disposed` and `handler` with `sync.RWMutex`: `HandleRequest` holds `RLock()` across dispatch (enabling full concurrent read parallelism while guaranteeing quiescence when `Dispose()` takes `Lock()`), and `Dispose()` atomically sets `disposed = true` and `handler = nil` idempotently.
   - `cmd/jiwa-wasm/main.go` registers `handleMcpRequest` through the existing `register(mcpBridge, "handleMcpRequest", ...)` helper so its `js.Func` is tracked in `funcs` and released inside `disposeOnce.Do`, which also calls `mcpHandler.Dispose()`, nils `mcpHandler`, and deletes both `globalThis.__jiwaMcp` and `globalThis.__jiwaCore`.

7. **Zero Core Churn, Zero Floats, and `< 2.5 MB` WASM Gzip Budget (`AC-10`, `AC-11`):**
   - `cmd/jiwa-wasm/mcp_bridge.go` and `cmd/jiwa-wasm/main.go` MUST introduce zero `float32`/`float64` tokens, zero third-party imports, and zero unlinked heavy Go stdlib packages (`regexp`, `net`, `net/http`, `crypto/*`, `text/template`, `html/template`, `compress/gzip`, `log/slog`, `flag`).
   - Stripped `GOOS=js GOARCH=wasm go build -ldflags="-s -w" -o /tmp/jiwa-core.wasm ./cmd/jiwa-wasm` compressed with `gzip -9` MUST remain strictly `< 2,621,440` bytes (`2.50 MiB`).

8. **Strict Charter & Wave 2B Scope Containment (`AC-12`):**
   - Tracked edits in Wave 2B are restricted strictly to `cmd/jiwa-wasm/mcp_bridge.go`, `cmd/jiwa-wasm/main.go`, `cmd/jiwa-wasm/protocol_test.go` (and epic docs under `docs/epics/shared-mcp-engine-cli-and-wasm/**`). Zero edits to `pkg/core/**`, `pkg/mcp/**`, `cmd/jiwa-cli/**`, `web/**`, `docs/ontology.cue`, or any protected path.

### 1.2 State Machine Rationale (`state_diagram_needed: false`)

Consistent with `01-destination-document.md`, `02b-epic-prd.md`, and `04a-trd-i-c4.md`, `state_diagram_needed` is explicitly **`false`**. Every MCP request is a stateless function delegated to `pkg/mcp.RequestHandler`, and the bridge lifecycle is a single irreversible `active -> disposed` boolean guard rather than a multi-stage workflow state machine.

---

## 2. Essential Complexity (Pure Domain Core)

Essential complexity lives exclusively in the build-tag-free `cmd/jiwa-wasm/mcp_bridge.go` with zero `syscall/js` imports, zero OS/network I/O, and zero dependency on `BridgeHandler`:

1. **`MCPPayloadPolicy` Value Object (`cmd/jiwa-wasm/mcp_bridge.go`):**
   - Immutable struct `{ MaxBytes int }` with `DefaultMCPPayloadPolicy()` (`mcp.MaxMCPMessageBytes` = `32 << 20`) and `NewMCPPayloadPolicy(maxBytes int)` (normalizing `<= 0` to `mcp.MaxMCPMessageBytes`).
   - Behavioral methods: `Max() int`, `ValidateLength(n int) error`, `ValidateString(raw string) error`, `ValidateBytes(raw []byte) error`. Rejects `n < 0 || n > p.Max()` with typed `score.NewDomainError(score.ErrPayloadTooLarge, ...)`; permits `0` so empty requests classify as `-32700`.

2. **`MCPBridgeHandler` Lifecycle Controller (`cmd/jiwa-wasm/mcp_bridge.go`):**
   - Private fields: `mu sync.RWMutex`, `handler mcp.RequestHandler`, `policy MCPPayloadPolicy`, `disposed bool`.
   - Constructors: `NewMCPBridgeHandler() *MCPBridgeHandler` (wiring `mcp.NewRouter()` + `DefaultMCPPayloadPolicy()`) and `NewMCPBridgeHandlerWithConfig(handler mcp.RequestHandler, policy MCPPayloadPolicy) *MCPBridgeHandler` (DIP injection for bounded-size/stub testing, safely defaulting nil handler or non-positive policy).
   - Behavioral methods:
     - `HandleRequest(raw string) string`: nil-safe, `RLock()`-protected, checks `disposed` (`-32603`), validates UTF-8 byte length (`-32600`), rejects blank/whitespace strings (`-32700`), delegates to `h.handler.HandleRequest([]byte(raw))`, returns `""` on `!emit`, otherwise `string(resp)`.
     - `Dispose()`: nil-safe, `Lock()`-protected, idempotently marks `disposed = true` and clears `handler = nil`.
     - `IsDisposed() bool`: nil-safe, `RLock()`-protected read of `disposed`.
     - `Policy() MCPPayloadPolicy`: nil-safe accessor returning the immutable `MCPPayloadPolicy` for `main.go`'s pre-copy UTF-16 length guard.
     - `RejectInvalidRequest(reason string) string`: emits a canonical compact `-32600` (`id: null`) JSON-RPC envelope via `marshalCompact` so `main.go` never hand-formats JSON error strings.

3. **Canonical Bridge Error Envelopes (`cmd/jiwa-wasm/mcp_bridge.go`):**
   - Internal wire DTOs `mcpRPCError` and `mcpRPCErrorResponse` encoded exclusively through existing `marshalCompact` (`SetEscapeHTML(false)`), via focused package helpers `mcpErrorJSON(code int, message string) string` and `mcpDisposedErrorJSON() string`.

### 2.1 File Layout & LOC Budget (`coding-ontology/v1` `<= 500` LOC)

| File | Role | Current LOC | Est. Post-Edit LOC | Ceiling |
| :--- | :--- | :---: | :---: | :---: |
| `cmd/jiwa-wasm/mcp_bridge.go` | Pure host-testable `MCPPayloadPolicy`, `MCPBridgeHandler`, and compact JSON-RPC error helpers (zero build tags) | 0 (new) | ~145 | `<= 500` |
| `cmd/jiwa-wasm/main.go` | Add `extractBoundedMCPRequest`; mount `__jiwaMcp` before `__jiwaCore`; clean up both in `dispose()` | 223 | ~265 | `<= 500` |
| `cmd/jiwa-wasm/protocol_test.go` | Add `TestMCPBridgeHandler` (`AC-8`) and `TestMCPBridgeLifecycle` (`AC-9`) covering 7-tool parity, isolation, bounds, concurrency, and mount/dispose contract | 1427 | ~1720 | test |
| `cmd/jiwa-wasm/protocol.go` | Untouched (`BridgeHandler`, `marshalCompact` reused in `package main`) | 440 | 440 | `<= 500` |
| `cmd/jiwa-wasm/rulepack_bridge.go` | Untouched | 170 | 170 | `<= 500` |

Every new or modified function stays strictly `<= 50` LOC, nesting `<= 3`, parameters `<= 4`, using flat early-return guard clauses.

---

## 3. Accidental Complexity (Adapters / Infrastructure)

All browser `syscall/js` interop is strictly quarantined inside `cmd/jiwa-wasm/main.go` (`//go:build js && wasm`):

1. **CSP-Safe O(1) String Extraction (`extractBoundedMCPRequest`):**
   - Rejects non-string `js.Value` (`undefined`, `null`, number, boolean, object, array, function) before boxing.
   - Boxes `arg` via `objectCtor.Invoke(arg)` and reads `.Get("length").Int()` in O(1) without allocating Go memory; validates against `policy.ValidateLength(strLen)`.
   - Copies `raw := arg.String()` and validates UTF-8 `policy.ValidateString(raw)` before returning to `MCPBridgeHandler`.
2. **Global Object Lifecycle (`main()`):**
   - Instantiates `mcpHandler := NewMCPBridgeHandler()` and `mcpBridge := objectCtor.New()`.
   - Registers `handleMcpRequest` via `register(mcpBridge, "handleMcpRequest", ...)` so its `js.Func` enters the shared `funcs` slice.
   - Guard order inside `handleMcpRequest`:
     1. `if mcpHandler == nil || mcpHandler.IsDisposed()` -> `mcpDisposedErrorJSON()` (`-32603`)
     2. `if len(args) < 1` -> `mcpHandler.RejectInvalidRequest("missing JSON-RPC request argument")` (`-32600`)
     3. `raw, err := extractBoundedMCPRequest(args[0], objectCtor, mcpHandler.Policy())` -> on error `mcpHandler.RejectInvalidRequest(err.Error())` (`-32600`)
     4. `return mcpHandler.HandleRequest(raw)`
   - Publishes `js.Global().Set("__jiwaMcp", mcpBridge)` strictly **before** `js.Global().Set("__jiwaCore", bridge)`.
   - Tears down both inside `disposeOnce.Do`: sets `handler = nil`, calls `mcpHandler.Dispose()` and sets `mcpHandler = nil`, calls `js.Global().Delete("__jiwaMcp")` and `js.Global().Delete("__jiwaCore")`, releases every `js.Func` in `funcs`, and closes `done`.

---

## 4. SOLID Interface Contracts & API Schemas

### 4.1 Consumer-Owned Interface Contracts (`ISP <= 4`, `DIP`)

| Consumer | Interface | Methods | ISP Budget | Production Binding |
| :--- | :--- | :--- | :---: | :--- |
| `cmd/jiwa-wasm` (`MCPBridgeHandler`) | `mcp.RequestHandler` | `HandleRequest(raw []byte) (resp []byte, emit bool)` | `1 / 4` | `*mcp.Router` (`mcp.NewRouter()`) |

`MCPBridgeHandler` accepts the 1-method `mcp.RequestHandler` interface (never reaching into `*mcp.Router` internals) and returns concrete `*MCPBridgeHandler`, satisfying both ISP (`1 <= 4`) and DIP.

### 4.2 Exact Go Public Contract (`cmd/jiwa-wasm/mcp_bridge.go`)

```go
package main

import "github.com/jiwa/jiwa/pkg/mcp"

type MCPPayloadPolicy struct {
	MaxBytes int // defaults to mcp.MaxMCPMessageBytes (32 MiB) when <= 0
}

func DefaultMCPPayloadPolicy() MCPPayloadPolicy
func NewMCPPayloadPolicy(maxBytes int) MCPPayloadPolicy
func (p MCPPayloadPolicy) Max() int
func (p MCPPayloadPolicy) ValidateLength(n int) error
func (p MCPPayloadPolicy) ValidateString(raw string) error
func (p MCPPayloadPolicy) ValidateBytes(raw []byte) error

type MCPBridgeHandler struct {
	// Unexported: mu sync.RWMutex, handler mcp.RequestHandler, policy MCPPayloadPolicy, disposed bool
}

func NewMCPBridgeHandler() *MCPBridgeHandler
func NewMCPBridgeHandlerWithConfig(handler mcp.RequestHandler, policy MCPPayloadPolicy) *MCPBridgeHandler
func (h *MCPBridgeHandler) HandleRequest(raw string) string
func (h *MCPBridgeHandler) Dispose()
func (h *MCPBridgeHandler) IsDisposed() bool
func (h *MCPBridgeHandler) Policy() MCPPayloadPolicy
func (h *MCPBridgeHandler) RejectInvalidRequest(reason string) string
```

### 4.3 Exact Browser JS Contract (`globalThis.__jiwaMcp`)

```ts
// Mounted strictly BEFORE globalThis.__jiwaCore; deleted inside __jiwaCore.dispose()
interface JiwaMcpGlobal {
  handleMcpRequest(jsonStr: string): string;
}
```

#### Deterministic Response Matrix (`handleMcpRequest` / `MCPBridgeHandler.HandleRequest`)

| Input / State | Return Value | JSON-RPC Error Code | Mutates `__jiwaCore`? |
| :--- | :--- | :---: | :---: |
| Bridge disposed (`mcpHandler == nil \|\| IsDisposed()`) | `{"jsonrpc":"2.0","id":null,"error":{"code":-32603,"message":"mcp wasm bridge disposed"}}` | `-32603` | No |
| Missing arg, `undefined`, `null`, number, bool, object, array | `{"jsonrpc":"2.0","id":null,"error":{"code":-32600,"message":"..."}}` | `-32600` | No |
| UTF-16 length `> MaxBytes` (pre-copy O(1)) or UTF-8 bytes `> MaxBytes` | `{"jsonrpc":"2.0","id":null,"error":{"code":-32600,"message":"..."}}` | `-32600` | No |
| `""` or whitespace-only string (`"  \t\r\n"`) | `{"jsonrpc":"2.0","id":null,"error":{"code":-32700,"message":"empty JSON-RPC request"}}` | `-32700` | No |
| Malformed JSON or trailing tokens | Router `-32700` response (`id: null`) | `-32700` | No |
| Valid notification (omitted `id`, e.g., `notifications/initialized`) | `""` (empty string) | none | No |
| Valid MCP request (`initialize`, `ping`, `tools/list`, `tools/call`) | Exact compact JSON-RPC response from `pkg/mcp.Router` (`SetEscapeHTML(false)`) | Router tier 1 or tier 2 (`isError`) | No |

---

## 5. 12-Factor App / Agent Compliance

| 12-Factor Principle | `wasm-mcp-bridge` Enforcement |
| :--- | :--- |
| **I. Codebase & II. Dependencies** | Single monorepo; zero third-party packages (`go.mod`, `go.sum` untouched); reuses only already-linked stdlib packages + Wave 1 `pkg/mcp` |
| **III. Config & IV. Backing Services** | Zero env vars, network sockets, or external credentials; executes 100% offline in browser WASM memory |
| **V. Build/Release/Run Parity** | Same `pkg/mcp.Router` compiled into native `jiwa-cli` and `GOOS=js GOARCH=wasm` `jiwa-core.wasm` under `< 2.5 MB` gzip budget |
| **VI. Stateless Processes** | `MCPBridgeHandler` stores zero musical scores, undo history, or active rule packs; every `tools/call` executes statelessly |
| **IX. Disposability** | Idempotent `MCPBridgeHandler.Dispose()` + `disposeOnce.Do` cleanly deletes `__jiwaMcp`, `__jiwaCore`, and releases all `js.Func` handles |
| **X. Dev/Prod & Transport Parity** | Host `go test -race` tests the exact `MCPBridgeHandler` compiled into WASM; wire JSON is byte-identical to `jiwa-cli mcp` |
| **XI. Deterministic Agent Contracts** | Zero debug `fmt.Print` output; strict JSON-RPC 2.0 error codes (`-32600`, `-32700`, `-32603`), `SetEscapeHTML(false)`, silent `""` notifications |

---

## 6. Domain Design Patterns & Behavioral Richness

Every domain type introduced in `wasm-mcp-bridge` owns concrete invariant-enforcing behavior (zero anemic `0`-method core domain structs; internal `mcpRPCError`/`mcpRPCErrorResponse` are strictly JSON wire DTOs):

1. **Value Object (`MCPPayloadPolicy`):**
   - *Pull Precondition:* Enforces the `0 <= n <= 32 MiB` payload boundary consistently across both O(1) JS UTF-16 length checks and Go UTF-8 byte checks, matching `ImportPayloadPolicy` and `RulePackPayloadPolicy` in `cmd/jiwa-wasm`.
   - *Behavioral Richness:* Immutable value object providing `Max()`, `ValidateLength(int)`, `ValidateString(string)`, and `ValidateBytes([]byte)` with typed `ErrPayloadTooLarge` errors and safe non-positive fallback normalization.
2. **Lifecycle Aggregate / Concurrency-Safe Facade (`MCPBridgeHandler`):**
   - *Pull Precondition:* Enforces the `active -> disposed` lifecycle invariant, concurrent read-parallelism vs. exclusive teardown quiescence (`sync.RWMutex`), and strict session isolation from `BridgeHandler`.
   - *Behavioral Richness:* Owns unexported `mu`, `handler`, `policy`, and `disposed` fields exclusively behind `HandleRequest(string) string`, `Dispose()`, `IsDisposed() bool`, `Policy() MCPPayloadPolicy`, and `RejectInvalidRequest(string) string` — never allowing adapters or callers to mutate `disposed` or `handler` directly.
3. **Consumer-Owned Port (`mcp.RequestHandler`, ISP `1/4`):**
   - *Pull Precondition:* Decouples the WASM lifecycle/bounds bridge from concrete `*mcp.Router` internals so unit tests can verify DIP, small custom payload ceilings, and concurrency/disposal behavior cleanly without 32 MiB allocations or `syscall/js`.
4. **Factory Constructors (`NewMCPBridgeHandler`, `NewMCPBridgeHandlerWithConfig`, `DefaultMCPPayloadPolicy`, `NewMCPPayloadPolicy`):**
   - *Pull Precondition:* Guarantees valid invariant initialization (non-nil `mcp.RequestHandler`, positive `MaxBytes`) and prevents zero-value misconfiguration.

---

## 7. Stage 5 Tech-Lead Review Checklist (Rejection Criteria)

During Stage 5 review of `domains/wasm-mcp-bridge/06-software.md`, reject immediately if **any** of the following occur:

- `cmd/jiwa-wasm/mcp_bridge.go` carries a `//go:build js && wasm` build tag, imports `syscall/js`, references `BridgeHandler`/`session.Session`/`RulePackSessionState`, or contains anemic `0`-method core structs or `float32`/`float64` tokens.
- `MCPPayloadPolicy.ValidateLength(0)` rejects zero-length strings (misclassifying `""` as `-32600` instead of `-32700`), or `HandleRequest` fails to return `""` for notifications, `-32700` for empty/whitespace strings, `-32600` for oversized strings, or `-32603` after `Dispose()`.
- `cmd/jiwa-wasm/main.go` sets `globalThis.__jiwaCore` before `globalThis.__jiwaMcp`, skips disposal check or `js.TypeString` check, calls `args[0].String()` before checking `objectCtor.Invoke(arg).Get("length").Int()`, omits `register(mcpBridge, "handleMcpRequest", ...)` (leaking `js.Func`), or fails to call `mcpHandler.Dispose()` and delete `__jiwaMcp` inside `dispose()`.
- Any non-test file exceeds `500` LOC, any function violates `coding-ontology/v1` complexity discipline (`fn <= 50` LOC, `nesting <= 3`, `params <= 4`), or `GOOS=js GOARCH=wasm go list -deps ./cmd/jiwa-wasm` links any forbidden heavy stdlib package (`regexp`, `net`, `net/http`, `crypto/*`, `text/template`, `html/template`, `compress/gzip`, `log/slog`, `flag`).
- Stripped `gzip -9` `jiwa-core.wasm` is `>= 2,621,440` bytes (`2.50 MiB`), or any file outside the exclusive Wave 2B write scope (`cmd/jiwa-wasm/mcp_bridge.go`, `cmd/jiwa-wasm/main.go`, `cmd/jiwa-wasm/protocol_test.go`) is modified.
- `go test -race -count=1 ./pkg/core/... ./pkg/mcp/... ./cmd/...`, `gate2Parity.test.ts`, `bizwf ontology check --json`, or `check:wasm-mcp-jsonrpc-bridge` in `./scripts/goal-agent-mcp-oracle.sh` fails.
