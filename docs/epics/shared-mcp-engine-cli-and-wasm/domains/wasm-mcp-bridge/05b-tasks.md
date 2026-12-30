# 05b. Implementation Task DAG — `wasm-mcp-bridge` (`shared-mcp-engine-cli-and-wasm`)

> **Epic:** `shared-mcp-engine-cli-and-wasm` (`jiwa` — Goal `agent-mcp-byo-and-review-ports`, Vertical Epic 1 of 3)  
> **Bounded Domain:** `wasm-mcp-bridge` (Wave 2B of 2 — starts after Wave 1 `mcp-core-router` merges `pkg/mcp/**` onto `main`; runs in parallel with Wave 2A `cli-mcp-stdio`)  
> **Specifications:** [05a-trd-ii.md](./05a-trd-ii.md) | [04a-trd-i-c4.md](../../04a-trd-i-c4.md) | [03c-test-fixtures.md](../../03c-test-fixtures.md)  
> **Exclusive Write Scope:** `cmd/jiwa-wasm/mcp_bridge.go` *(new)*, `cmd/jiwa-wasm/main.go` *(modify)*, `cmd/jiwa-wasm/protocol_test.go` *(modify)*  
> **Frozen / Forbidden Paths:** `pkg/core/**`, `pkg/mcp/**`, `cmd/jiwa-cli/**`, `cmd/jiwa-wasm/protocol.go`, `cmd/jiwa-wasm/rulepack_bridge.go`, `web/**`, `docs/ontology.cue`, `testdata/corpus/**`, `scripts/goal-agent-mcp-oracle.sh`, `scripts/goal-verify.sh`, `.bizwf/goals/**`, `.github/workflows/**`, `Makefile`, `go.mod`, `go.sum`

---

## 1. Execution Order & Dependency DAG Summary

| Task ID | Title | `deps` | Linked ACs / Fixtures |
| :--- | :--- | :--- | :--- |
| **`WMB-01`** | Host-Testable `MCPPayloadPolicy` & `MCPBridgeHandler` (`cmd/jiwa-wasm/mcp_bridge.go`) | `[]` | `AC-8`, `AC-9`, `AC-10` (`AC8-01..06`, `AC9-04`) |
| **`WMB-02`** | `globalThis.__jiwaMcp` Mount Order, CSP-Safe O(1) Length Guard & Unified `dispose()` (`cmd/jiwa-wasm/main.go`) | `["WMB-01"]` | `AC-9`, `AC-11` (`AC9-01..03`) |
| **`WMB-03`** | Host-Testable Parity, Session Isolation, Concurrency & Lifecycle Tests (`cmd/jiwa-wasm/protocol_test.go`) | `["WMB-01", "WMB-02"]` | `AC-8`, `AC-9`, `AC-10` (`AC8-01..06`, `AC9-01..04`) |
| **`WMB-04`** | Wave 2B Certification Gate: `-race` Suite, Dep Hygiene, `< 2.5 MB` WASM Gzip, V8/WASM Smoke, Ontology & Oracle Check 4 | `["WMB-03"]` | `AC-8`, `AC-9`, `AC-10`, `AC-11`, `AC-12` |

---

## 2. Detailed Task Specifications

### `WMB-01` — Host-Testable `MCPPayloadPolicy` & `MCPBridgeHandler` (`cmd/jiwa-wasm/mcp_bridge.go`)
- **`deps`:** `[]` *(Wave 2B precondition: Wave 1 `mcp-core-router` merged onto `main` providing `pkg/mcp`)*
- **`blast_radius`:**
  - `cmd/jiwa-wasm/mcp_bridge.go` *(create — zero build tags, `package main`)*
- **Implementation Requirements:**
  - Create `cmd/jiwa-wasm/mcp_bridge.go` with **no** `//go:build` tag and **no** `syscall/js` import, using only stdlib (`encoding/json`, `fmt`, `strings`, `sync`), `github.com/jiwa/jiwa/pkg/core/score`, and `github.com/jiwa/jiwa/pkg/mcp`.
  - Implement immutable `MCPPayloadPolicy` value object (`MaxBytes int`):
    - `DefaultMCPPayloadPolicy()` returns `MCPPayloadPolicy{MaxBytes: mcp.MaxMCPMessageBytes}` (`32 << 20`).
    - `NewMCPPayloadPolicy(maxBytes int)` normalizes `maxBytes <= 0` to `mcp.MaxMCPMessageBytes`.
    - `Max() int` returns the effective positive ceiling (`mcp.MaxMCPMessageBytes` when `p.MaxBytes <= 0`).
    - `ValidateLength(n int) error` rejects `n < 0 || n > p.Max()` with `score.NewDomainError(score.ErrPayloadTooLarge, ...)`; allows `n == 0` so empty requests classify as `-32700` Parse Error rather than `-32600`.
    - `ValidateString(raw string) error` and `ValidateBytes(raw []byte) error` delegate to `ValidateLength`.
  - Implement concurrency-safe `MCPBridgeHandler` holding unexported `mu sync.RWMutex`, `handler mcp.RequestHandler`, `policy MCPPayloadPolicy`, and `disposed bool` (zero references to `BridgeHandler`, `session.Session`, or `RulePackSessionState`):
    - `NewMCPBridgeHandler() *MCPBridgeHandler` delegates to `NewMCPBridgeHandlerWithConfig(mcp.NewRouter(), DefaultMCPPayloadPolicy())`.
    - `NewMCPBridgeHandlerWithConfig(handler mcp.RequestHandler, policy MCPPayloadPolicy) *MCPBridgeHandler` defaults nil `handler` to `mcp.NewRouter()` and non-positive `policy` to `DefaultMCPPayloadPolicy()`.
    - `HandleRequest(raw string) string`:
      1. Guard `h == nil` -> return `mcpDisposedErrorJSON()` (`-32603`, `id: null`, `"mcp wasm bridge disposed"`).
      2. Acquire `h.mu.RLock(); defer h.mu.RUnlock()`.
      3. Guard `h.disposed || h.handler == nil` -> return `mcpDisposedErrorJSON()` (`-32603`).
      4. Validate `h.policy.ValidateString(raw)` -> on error return `mcpErrorJSON(mcp.CodeInvalidRequest, err.Error())` (`-32600`, `id: null`).
      5. Guard `strings.TrimSpace(raw) == ""` -> return `mcpErrorJSON(mcp.CodeParseError, "empty JSON-RPC request")` (`-32700`, `id: null`).
      6. Delegate `resp, emit := h.handler.HandleRequest([]byte(raw))`; return `""` when `!emit`, else `string(resp)`.
    - `Dispose()`: nil-safe, `h.mu.Lock(); defer h.mu.Unlock()`, idempotently sets `h.disposed = true` and `h.handler = nil`.
    - `IsDisposed() bool`: nil-safe, `h.mu.RLock(); defer h.mu.RUnlock()`, returns `h.disposed`.
    - `Policy() MCPPayloadPolicy`: nil-safe accessor returning `h.policy` (or `DefaultMCPPayloadPolicy()` if nil).
    - `RejectInvalidRequest(reason string) string`: returns `mcpErrorJSON(mcp.CodeInvalidRequest, reason)` (`-32600`, `id: null`).
  - Serialize all bridge-synthesized JSON-RPC error envelopes via existing `marshalCompact` (`SetEscapeHTML(false)`) using typed `mcpRPCError` and `mcpRPCErrorResponse{JSONRPC: "2.0", ID: json.RawMessage("null"), Error: ...}`.
  - Keep `cmd/jiwa-wasm/mcp_bridge.go` `<= 200` LOC (`<= 500` ceiling), every function `<= 50` LOC, nesting `<= 3`, zero `float32`/`float64`, and flat guard clauses.
- **`oracle`:**
  ```bash
  go test -race -count=1 ./cmd/jiwa-wasm/... && ! grep -rnE '\bfloat(32|64)\b' cmd/jiwa-wasm/mcp_bridge.go
  ```
- **`done_when`:** `cmd/jiwa-wasm/mcp_bridge.go` compiles natively on the host OS without build tags, all existing `cmd/jiwa-wasm` tests pass under `-race`, and zero floats or `syscall/js` references exist in `mcp_bridge.go`.

---

### `WMB-02` — `globalThis.__jiwaMcp` Mount Order, CSP-Safe O(1) Length Guard & Unified `dispose()` (`cmd/jiwa-wasm/main.go`)
- **`deps`:** `["WMB-01"]`
- **`blast_radius`:**
  - `cmd/jiwa-wasm/main.go` *(modify — `//go:build js && wasm`)*
- **Implementation Requirements:**
  - Add `extractBoundedMCPRequest(arg, objectCtor js.Value, policy MCPPayloadPolicy) (string, error)` in `cmd/jiwa-wasm/main.go`:
    1. Reject `arg.Type() != js.TypeString` (catching `undefined`, `null`, numbers, booleans, objects, arrays, functions).
    2. Read UTF-16 code-unit length in O(1) via `strLen := objectCtor.Invoke(arg).Get("length").Int()` (CSP-safe, never panicking on primitive JS strings) and validate `policy.ValidateLength(strLen)` **before** calling `arg.String()`.
    3. Copy `raw := arg.String()` and re-validate UTF-8 byte length via `policy.ValidateString(raw)`.
    4. Return `raw, nil`.
  - In `main()`:
    1. Instantiate `mcpHandler := NewMCPBridgeHandler()` alongside `handler := NewBridgeHandler()`.
    2. Create `mcpBridge := objectCtor.New()`.
    3. Register `handleMcpRequest` via the existing `register(mcpBridge, "handleMcpRequest", ...)` helper (so its `js.Func` is automatically released inside `disposeOnce.Do`):
       - Guard `mcpHandler == nil || mcpHandler.IsDisposed()` first -> return `mcpDisposedErrorJSON()` (`-32603`).
       - Guard `len(args) < 1` -> return `mcpHandler.RejectInvalidRequest("missing JSON-RPC request argument")` (`-32600`).
       - Call `extractBoundedMCPRequest(args[0], objectCtor, mcpHandler.Policy())` -> on error return `mcpHandler.RejectInvalidRequest(err.Error())` (`-32600`).
       - Return `mcpHandler.HandleRequest(raw)`.
    4. Update `dispose()` inside `disposeOnce.Do` to call `mcpHandler.Dispose()`, set `mcpHandler = nil`, and call `js.Global().Delete("__jiwaMcp")` alongside `js.Global().Delete("__jiwaCore")` before releasing all `funcs` and closing `done`.
    5. Publish `js.Global().Set("__jiwaMcp", mcpBridge)` strictly **before** `js.Global().Set("__jiwaCore", bridge)` so `BrowserWasmLoader` polling `__jiwaCore` always observes `__jiwaMcp` already mounted.
  - Keep `cmd/jiwa-wasm/main.go` `<= 300` LOC (`<= 500` ceiling), every function `<= 50` LOC, nesting `<= 3`, and import zero forbidden heavy stdlib packages.
- **`oracle`:**
  ```bash
  GOOS=js GOARCH=wasm go build -ldflags="-s -w" -o /tmp/jiwa-core-wmb02.wasm ./cmd/jiwa-wasm && \
  rm -f /tmp/jiwa-core-wmb02.wasm && \
  grep -n "__jiwaMcp\|__jiwaCore\|dispose" cmd/jiwa-wasm/main.go
  ```
- **`done_when`:** `GOOS=js GOARCH=wasm go build` succeeds with zero errors, `js.Global().Set("__jiwaMcp", ...)` appears strictly on an earlier line than `js.Global().Set("__jiwaCore", ...)`, `extractBoundedMCPRequest` checks `objectCtor.Invoke(arg).Get("length").Int()` before `arg.String()`, and `dispose()` cleans up `mcpHandler`, `__jiwaMcp`, `__jiwaCore`, and all `js.Func` handles.

---

### `WMB-03` — Host-Testable Parity, Session Isolation, Concurrency & Lifecycle Tests (`cmd/jiwa-wasm/protocol_test.go`)
- **`deps`:** `["WMB-01", "WMB-02"]`
- **`blast_radius`:**
  - `cmd/jiwa-wasm/protocol_test.go` *(modify — host-runnable tests)*
- **Implementation Requirements:**
  - Add **`TestMCPBridgeHandler`** covering every `AC-8` fixture (`AC8-01`–`AC8-06`):
    1. **`AC8-02` (7-tool parity & zero HTML escaping):** Load `web/src/editor/adapters/demoAbideWithMe.json` plus a synthesized `.mxl` ZIP archive (base64-encoded) and invoke `initialize`, `ping`, `tools/list`, and all 7 tools (`validate_score`, `lint_score`, `dispatch_commands`, `compile_playback`, `encode_rehearsal_link`, `import_musicxml`, `export_musicxml`) through `MCPBridgeHandler.HandleRequest`. Assert `isError: false`, byte-identical output compared against direct `mcp.NewRouter().HandleRequest`, and zero `\u0026`, `\u003c`, or `\u003e` escaping in raw wire JSON (verifying literal `&` in `encode_rehearsal_link` and literal `<score-partwise` in `export_musicxml`).
    2. **`AC8-03` (Notifications):** Valid omitted-`id` `notifications/initialized` and unknown `notifications/*` return `""` (empty string).
    3. **`AC8-04` (Empty / whitespace / malformed JSON):** `""`, `"   \t\r\n"`, and `{"jsonrpc":"2.0"` return compact JSON-RPC `-32700` with `"id":null`.
    4. **`AC8-05` (Payload bounds & invalid-arg helper):** Verify `DefaultMCPPayloadPolicy().Max() == mcp.MaxMCPMessageBytes`, `ValidateLength(mcp.MaxMCPMessageBytes) == nil`, `ValidateLength(mcp.MaxMCPMessageBytes + 1)` returns `ErrPayloadTooLarge`, `ValidateLength(0) == nil`, `ValidateLength(-1)` returns error; construct `NewMCPBridgeHandlerWithConfig(mcp.NewRouter(), NewMCPPayloadPolicy(128))` and assert a 129-byte request returns compact JSON-RPC `-32600` (`"id":null`) without invoking the router; assert `RejectInvalidRequest("bad arg")` returns compact `-32600` (`"id":null`).
    5. **`AC8-06` (Strict session isolation):** Create both `BridgeHandler` and `MCPBridgeHandler`. Mutate `BridgeHandler` (`NewPreset("satb-choir")`, `Dispatch` a note so `Revision > 0` and `CanUndo == true`, and `SetRulePack` to a custom tight-soprano rule pack). Snapshot `ExportJSON()`, `session.HistoryMeta()`, `rulePacks.Active()`, and `Lint()`. Execute `dispatch_commands` and `lint_score` (with `"none"` and `"strings"`) via `MCPBridgeHandler`. Assert `BridgeHandler`'s score JSON, `HistoryMeta`, `activePack`, and `Lint()` are 100% byte-identical before and after.
  - Add **`TestMCPBridgeLifecycle`** covering every `AC-9` fixture (`AC9-01`–`AC9-04`) plus race-safety:
    1. **`AC9-04` (Disposal state machine & nil safety):** Verify `IsDisposed()` transitions `false -> true`, repeated `Dispose()` calls are idempotent and panic-free, post-dispose `HandleRequest` (both valid request and notification) returns compact JSON-RPC `-32603` (`"id":null`, `"mcp wasm bridge disposed"`), and nil `*MCPBridgeHandler` returns `-32603` / `IsDisposed() == true` without panicking.
    2. **Concurrent `-race` stress:** Launch multiple goroutines issuing `HandleRequest` concurrently while another goroutine invokes `Dispose()`; assert every response is either a valid `ping` result or deterministic `-32603` disposed error with zero data races.
    3. **`AC9-01..03` (Source contract check on `cmd/jiwa-wasm/main.go`):** Read `main.go` and assert:
       - `js.Global().Set("__jiwaMcp"` occurs strictly before `js.Global().Set("__jiwaCore"`.
       - `extractBoundedMCPRequest` checks `objectCtor.Invoke(arg).Get("length").Int()` before `arg.String()`.
       - `register(mcpBridge, "handleMcpRequest",` is used so `js.Func` is released in `dispose()`.
       - `dispose()` calls `mcpHandler.Dispose()` and deletes both `"__jiwaMcp"` and `"__jiwaCore"`.
- **`oracle`:**
  ```bash
  go test -race -count=1 -v -run 'TestMCPBridge(Handler|Lifecycle)' ./cmd/jiwa-wasm/...
  ```
- **`done_when`:** Every subtest in `TestMCPBridgeHandler` and `TestMCPBridgeLifecycle` passes with `-race` and zero skipped assertions.

---

### `WMB-04` — Wave 2B Certification Gate: `-race` Suite, Dep Hygiene, `< 2.5 MB` WASM Gzip, V8/WASM Smoke, Ontology & Oracle Check 4
- **`deps`:** `["WMB-03"]`
- **`blast_radius`:**
  - Read-only verification only (zero tracked source edits)
- **Implementation Requirements:**
  - Run full Go race suite: `go test -race -count=1 ./pkg/core/... ./pkg/mcp/... ./cmd/...`.
  - Verify zero forbidden heavy stdlib dependencies in `GOOS=js GOARCH=wasm go list -deps ./cmd/jiwa-wasm` (`regexp`, `net`, `net/http`, `crypto/.*`, `text/template`, `html/template`, `compress/gzip`, `log/slog`, `flag`).
  - Build stripped `GOOS=js GOARCH=wasm go build -ldflags="-s -w" -o /tmp/jiwa-core-wmb.wasm ./cmd/jiwa-wasm` and verify `gzip -9 -c /tmp/jiwa-core-wmb.wasm | wc -c` is strictly `< 2,621,440` bytes (`2.50 MiB`, `AC-11`).
  - Run a real V8/Node + `web/public/wasm_exec.js` smoke check against `/tmp/jiwa-core-wmb.wasm` confirming:
    - `globalThis.__jiwaMcp.handleMcpRequest` is already defined the instant `globalThis.__jiwaCore` appears (`AC9-01`).
    - Missing arg, `undefined`, `null`, `123`, and `{}` return JSON-RPC `-32600` (`AC9-02`).
    - `""` and `"   "` return JSON-RPC `-32700` (`AC8-04`).
    - `{"jsonrpc":"2.0","method":"notifications/initialized"}` returns `""` (`AC8-03`).
    - `tools/list` returns all 7 tools in canonical order, and `lint_score` on `demoAbideWithMe.json` returns `isError: false` with `0` diagnostics (`AC8-02`).
    - `globalThis.__jiwaCore.dispose()` deletes **both** `globalThis.__jiwaMcp` and `globalThis.__jiwaCore` (`AC9-03`).
  - Run `npm --prefix web run test -- src/core-client/__tests__/gate2Parity.test.ts` to verify zero regression on `__jiwaCore` boot time, latency, heap, and CLI↔WASM parity.
  - Run `bizwf ontology check --json` and verify `status: "ok"` (`0` diagnostics).
  - Verify zero forbidden path edits via `git diff --name-only` (only `cmd/jiwa-wasm/{mcp_bridge,main,protocol_test}.go` and `docs/epics/shared-mcp-engine-cli-and-wasm/**`).
  - Run `./scripts/goal-agent-mcp-oracle.sh` and confirm `check:go-core-zero-regression`, `check:wasm-mcp-jsonrpc-bridge`, and `check:web-typecheck-and-unit-tests` pass (reaching `>= 4/7`, `57.14%` alongside Wave 2A `cli-mcp-stdio`).
- **`oracle`:**
  ```bash
  go test -race -count=1 ./pkg/core/... ./pkg/mcp/... ./cmd/... && \
  ! GOOS=js GOARCH=wasm go list -deps ./cmd/jiwa-wasm | grep -E '^(regexp|net|net/http|crypto/.*|text/template|html/template|compress/gzip|log/slog|flag)$' && \
  GOOS=js GOARCH=wasm go build -ldflags="-s -w" -o /tmp/jiwa-core-wmb.wasm ./cmd/jiwa-wasm && \
  test "$(gzip -9 -c /tmp/jiwa-core-wmb.wasm | wc -c)" -lt 2621440 && \
  node -e '
    const fs = require("fs"), vm = require("vm");
    vm.runInThisContext(fs.readFileSync("web/public/wasm_exec.js", "utf8"));
    (async () => {
      const go = new globalThis.Go();
      const { instance } = await WebAssembly.instantiate(fs.readFileSync("/tmp/jiwa-core-wmb.wasm"), go.importObject);
      const exited = go.run(instance);
      while (!globalThis.__jiwaCore) await new Promise(r => setTimeout(r, 1));
      if (!globalThis.__jiwaMcp || typeof globalThis.__jiwaMcp.handleMcpRequest !== "function") throw new Error("__jiwaMcp missing");
      const call = (...a) => globalThis.__jiwaMcp.handleMcpRequest(...a);
      for (const bad of [[], [undefined], [null], [123], [{}]]) {
        const r = JSON.parse(call(...bad));
        if (r.error?.code !== -32600) throw new Error("expected -32600 got " + JSON.stringify(r));
      }
      if (JSON.parse(call("")).error?.code !== -32700) throw new Error("expected -32700 on empty");
      if (call("{\"jsonrpc\":\"2.0\",\"method\":\"notifications/initialized\"}") !== "") throw new Error("expected silent notification");
      const tools = JSON.parse(call("{\"jsonrpc\":\"2.0\",\"id\":1,\"method\":\"tools/list\"}")).result.tools;
      if (tools.length !== 7) throw new Error("expected 7 tools");
      const score = JSON.parse(fs.readFileSync("web/src/editor/adapters/demoAbideWithMe.json", "utf8"));
      const lint = JSON.parse(call(JSON.stringify({ jsonrpc: "2.0", id: 2, method: "tools/call", params: { name: "lint_score", arguments: { score, pack: "choral" } } })));
      if (lint.result?.isError !== false) throw new Error("lint_score failed: " + JSON.stringify(lint));
      globalThis.__jiwaCore.dispose();
      await exited;
      if (globalThis.__jiwaMcp !== undefined || globalThis.__jiwaCore !== undefined) throw new Error("globals leaked after dispose");
    })().catch(e => { console.error(e); process.exit(1); });
  ' && \
  rm -f /tmp/jiwa-core-wmb.wasm && \
  npm --prefix web run test -- src/core-client/__tests__/gate2Parity.test.ts && \
  bizwf ontology check --json && \
  test -z "$(git diff --name-only -- pkg/core pkg/mcp cmd/jiwa-cli cmd/jiwa-wasm/protocol.go cmd/jiwa-wasm/rulepack_bridge.go web docs/ontology.cue testdata/corpus scripts/goal-agent-mcp-oracle.sh scripts/goal-verify.sh .bizwf/goals .github/workflows Makefile go.mod go.sum)" && \
  (./scripts/goal-agent-mcp-oracle.sh || true)
  ```
- **`done_when`:** `go test -race`, zero forbidden WASM deps, stripped `gzip -9 < 2,621,440` B, V8/WASM `__jiwaMcp` smoke check, `gate2Parity.test.ts`, and `bizwf ontology check --json` all exit `0`; zero forbidden files are touched; and `./scripts/goal-agent-mcp-oracle.sh` reports `check:wasm-mcp-jsonrpc-bridge` green.
