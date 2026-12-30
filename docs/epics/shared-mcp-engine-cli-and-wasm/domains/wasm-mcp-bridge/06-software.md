# 06. Software Implementation — `wasm-mcp-bridge`

> **Epic:** `shared-mcp-engine-cli-and-wasm` (`jiwa` — Goal `agent-mcp-byo-and-review-ports`, Vertical Epic 1 of 3)  
> **Bounded Domain:** `wasm-mcp-bridge` (Wave 2B of 2)  
> **Upstream Contracts:** [05a-trd-ii.md](./05a-trd-ii.md) | [05b-tasks.md](./05b-tasks.md) | [04a-trd-i-c4.md](../../04a-trd-i-c4.md) | [03c-test-fixtures.md](../../03c-test-fixtures.md)  
> **Status:** Ready for Tier 2 Tech Lead review (`WMB-01`–`WMB-04` complete; all domain oracles green)

---

## 1. Summary of Changes

Implemented the stateless, concurrency-safe, host-testable browser WebAssembly JSON-RPC 2.0 bridge for `pkg/mcp` with zero mutations to interactive editor state (`BridgeHandler`, `session.Session`, `RulePackSessionState`) and zero edits outside the Wave 2B exclusive write scope.

| File | Action | LOC | Purpose |
| :--- | :--- | :---: | :--- |
| [mcp_bridge.go](../../../../../../cmd/jiwa-wasm/mcp_bridge.go) | created | 175 | Build-tag-free `MCPPayloadPolicy` (`32 MiB` ceiling, permits `0` so `""` classifies as `-32700`), `MCPBridgeHandler` (`sync.RWMutex`, nil-safe, idempotent `Dispose()`, `RejectInvalidRequest`), compact error envelopes via `marshalCompact` (`SetEscapeHTML(false)`). Zero `syscall/js`, zero `float32`/`float64`, zero references to `BridgeHandler`. |
| [main.go](../../../../../../cmd/jiwa-wasm/main.go) | modified | 263 | Added CSP-safe O(1) pre-copy length guard `extractBoundedMCPRequest` (`objectCtor.Invoke(arg).Get("length").Int()` before `arg.String()`), registered `handleMcpRequest` via `register()` for `js.Func` cleanup, mounted `globalThis.__jiwaMcp` strictly before `globalThis.__jiwaCore`, and updated `disposeOnce.Do` to call `mcpHandler.Dispose()` and delete both `__jiwaMcp` and `__jiwaCore`. |
| [protocol_test.go](../../../../../../cmd/jiwa-wasm/protocol_test.go) | modified | 1764 | Added `TestMCPBridgeHandler` (`AC8-02`–`AC8-06`: 7-tool parity & zero HTML escaping, silent notifications, `-32700` empty/malformed, `MCPPayloadPolicy` bounds & `RejectInvalidRequest`, strict session isolation from `BridgeHandler`) and `TestMCPBridgeLifecycle` (`AC9-04` disposal state machine & nil safety, concurrent `-race` stress, `AC9-01..03` `main.go` source contract check). |

---

## 2. Task Completion Matrix

| Task ID | Status | Key Verification |
| :--- | :---: | :--- |
| **`WMB-01`** | Done | `cmd/jiwa-wasm/mcp_bridge.go` created (175 LOC, no build tags, no `syscall/js`, no `float32`/`float64`). |
| **`WMB-02`** | Done | `GOOS=js GOARCH=wasm go build -ldflags="-s -w"` succeeded; `__jiwaMcp` mounted strictly before `__jiwaCore`; O(1) length guard before `arg.String()`; `dispose()` cleans up `mcpHandler`, `__jiwaMcp`, `__jiwaCore`, and `js.Func` handles. |
| **`WMB-03`** | Done | `TestMCPBridgeHandler` (5/5 subtests) and `TestMCPBridgeLifecycle` (3/3 subtests) passed under `go test -race -count=1`. |
| **`WMB-04`** | Done | Full Go `-race` suite, WASM dep hygiene, `gzip -9` budget, V8/Node smoke check, `gate2Parity.test.ts`, `bizwf ontology check --json`, and `./scripts/goal-agent-mcp-oracle.sh` (`4/7`, `57.14%`) all verified. |

---

## 3. Verification Evidence

### 3.1 Targeted MCP Bridge Tests (`-race`)
```text
PASS ok github.com/jiwa/jiwa/cmd/jiwa-wasm 1.249s
- TestMCPBridgeHandler/AC8-02_7-tool_parity_and_zero_HTML_escaping (0.22s)
- TestMCPBridgeHandler/AC8-03_notifications_return_empty_string (0.00s)
- TestMCPBridgeHandler/AC8-04_empty_whitespace_and_malformed_JSON_return_-32700 (0.00s)
- TestMCPBridgeHandler/AC8-05_payload_bounds_and_RejectInvalidRequest (0.00s)
- TestMCPBridgeHandler/AC8-06_strict_session_isolation_from_BridgeHandler (0.01s)
- TestMCPBridgeLifecycle/AC9-04_disposal_state_machine_and_nil_safety (0.00s)
- TestMCPBridgeLifecycle/concurrent_HandleRequest_and_Dispose_race_safety (0.00s)
- TestMCPBridgeLifecycle/AC9-01..03_main.go_mount_order_and_dispose_contract (0.00s)
```
Float check (`! grep -rnE '\bfloat(32|64)\b' cmd/jiwa-wasm/mcp_bridge.go`): **PASS** (0 matches).

### 3.2 Full Go `-race` Suite & WASM Hygiene / Budget / V8 Smoke
```text
ok github.com/jiwa/jiwa/pkg/core           1.353s
ok github.com/jiwa/jiwa/pkg/core/dsl       1.022s
ok github.com/jiwa/jiwa/pkg/core/lint      1.041s
ok github.com/jiwa/jiwa/pkg/core/measure   1.018s
ok github.com/jiwa/jiwa/pkg/core/musicxml 16.585s
ok github.com/jiwa/jiwa/pkg/core/note      1.020s
ok github.com/jiwa/jiwa/pkg/core/playback  1.403s
ok github.com/jiwa/jiwa/pkg/core/score     1.554s
ok github.com/jiwa/jiwa/pkg/core/session   1.529s
ok github.com/jiwa/jiwa/pkg/mcp            5.770s
ok github.com/jiwa/jiwa/cmd/jiwa-cli      16.515s
ok github.com/jiwa/jiwa/cmd/jiwa-wasm     11.167s
Forbidden WASM stdlib deps: 0 matches (PASS)
WASM_GZIP_BYTES=2124776 (< 2,621,440 B / 2.50 MiB limit — 496,664 B headroom)
V8_WASM_SMOKE=OK
```

### 3.3 Web Gate #2 Parity, Ontology & Goal Oracle
- `npm --prefix web run test -- src/core-client/__tests__/gate2Parity.test.ts`: **6/6 passed** (`gzip-9=2138549 bytes`, cold boot `27.51ms`, 100x p95 `3.040ms`, 1000x dispatch+undo heapDelta `-5.53 MB`).
- `bizwf ontology check --json`: `{"schema":"ontology/v1","repo":"jiwa","status":"ok","checked_files":186,"diagnostics":null}`.
- `./scripts/goal-agent-mcp-oracle.sh`:
  ```text
  BIZWF_ORACLE_METRIC=57.14
  AGENT_MCP_SUMMARY: checks=4/7 threshold_ok=False
  FAIL check:llms-and-ai-discovery-files: missing web/public/llms.txt
  FAIL check:e2e-byo-agent-byok-and-rehearse-airgap: missing BYO-agent testids in web/src: agent-bridge-btn, agent-copy-prompt-btn, agent-reply-input, agent-apply-btn
  FAIL check:e2e-ghost-diff-and-bar-review-port: missing ghost-diff/bar-review overlay testids in web/src: ghost-diff-accept-btn, ghost-diff-audition-btn, bar-review-badge
  ```
  All 4 Epic 1 checks (`check:go-core-zero-regression`, `check:cli-mcp-stdio-and-parity`, `check:wasm-mcp-jsonrpc-bridge`, `check:web-typecheck-and-unit-tests`) passed. The 3 remaining failures belong to later vertical epics (Epics 2 & 3).

---

## 4. Scope Containment Note

- Wave 2B (`wasm-mcp-bridge`) modified strictly:
  - `cmd/jiwa-wasm/mcp_bridge.go` *(new)*
  - `cmd/jiwa-wasm/main.go` *(modified)*
  - `cmd/jiwa-wasm/protocol_test.go` *(modified)*
  - `docs/epics/shared-mcp-engine-cli-and-wasm/domains/wasm-mcp-bridge/06-software.md` *(this document)*
- Zero edits were made to `pkg/core/**`, `pkg/mcp/**`, `cmd/jiwa-wasm/protocol.go`, `cmd/jiwa-wasm/rulepack_bridge.go`, `web/**`, `docs/ontology.cue`, `testdata/corpus/**`, `scripts/goal-agent-mcp-oracle.sh`, `scripts/goal-verify.sh`, `.bizwf/goals/**`, `.github/workflows/**`, `Makefile`, `go.mod`, or `go.sum`.
- Concurrent working-tree edits in `cmd/jiwa-cli/main.go` and `cmd/jiwa-cli/main_test.go` originate from the parallel Wave 2A (`cli-mcp-stdio`) worker sharing the workspace and were left untouched.
