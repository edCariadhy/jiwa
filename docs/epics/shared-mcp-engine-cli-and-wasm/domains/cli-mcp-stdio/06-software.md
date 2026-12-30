# 06. Software Implementation Report — `cli-mcp-stdio` (`shared-mcp-engine-cli-and-wasm`)

> **Epic:** `shared-mcp-engine-cli-and-wasm` (`jiwa` — Goal `agent-mcp-byo-and-review-ports`, Vertical Epic 1 of 3)  
> **Bounded Domain:** `cli-mcp-stdio` (Wave 2A — depends on Wave 1 `mcp-core-router` merged on `main`)  
> **Status:** Complete — Ready for Tier 2 Tech Lead review (`bizwf handoff`)  
> **Upstream Contracts:** [05a-trd-ii.md](./05a-trd-ii.md) | [05b-tasks.md](./05b-tasks.md) | [03c-test-fixtures.md](../../03c-test-fixtures.md) | [04a-trd-i-c4.md](../../04a-trd-i-c4.md)

---

## Summary

Added the zero-argument `jiwa-cli mcp` subcommand using a two-stage arity guard in `cmd/jiwa-cli/main.go` and a thin, fail-closed stdio command runner in `cmd/jiwa-cli/mcp.go` delegating all framing and JSON-RPC 2.0 routing to Wave 1 `pkg/mcp` at the shared `32 MiB` ceiling (`mcp.MaxMCPMessageBytes`). All eight legacy subcommands preserve identical missing-argument error behavior, and Oracle Check 3 (`check:cli-mcp-stdio-jsonrpc`) passes.

---

## Delivered Files & Line Counts (`<= 500` LOC Ratchet)

| File | LOC | Responsibility |
| :--- | :---: | :--- |
| `cmd/jiwa-cli/main.go` | `477` | Extracted `cliUsageErr()` including `mcp`; two-stage arity guard (`len(args) < 1`, route `mcp`, then `len(args) < 2`) preserving all 8 legacy subcommands |
| `cmd/jiwa-cli/mcp.go` | `105` | `MCPCLIOptions` value object (`Validate`, `StdioOptions`), `parseMCPArgs`, 1-method consumer-owned `MCPStdioServer` port, `stdioMCPServer` adapter (`mcp.ServeStdioWithOptions`), `MCPCommandRunner` (`NewMCPCommandRunner`, `Run`), `runMCP` |
| `cmd/jiwa-cli/main_test.go` | `1074` | `TestCLIMCPArityAndRegression` (`AC6-01..07` + `MCPCommandRunner` unit tests) and `TestStdioFraming` (`AC7-01..07` + Oracle Check 3 parity with `demoAbideWithMe.json`) |

---

## Task Checklist (`05b-tasks.md`)

- **`CMS-01` (Two-Stage CLI Arity Guard & Fail-Closed `jiwa-cli mcp` Runner):** Done (`cmd/jiwa-cli/main.go`, `cmd/jiwa-cli/mcp.go`).
- **`CMS-02` (Arity, Fail-Closed Error Matrix & CLI Regression Tests):** Done (`TestCLIMCPArityAndRegression` in `cmd/jiwa-cli/main_test.go`).
- **`CMS-03` (Large-Payload `> 64 KiB` Stdio Framing & Oracle Parity Tests):** Done (`TestStdioFraming` in `cmd/jiwa-cli/main_test.go`).
- **`CMS-04` (Wave 2A Verification Gate):** Done — all gates green (see evidence below).

---

## Verification Evidence

- **Targeted Tests (`TestCLIMCPArityAndRegression|TestStdioFraming`):** `go test -race -count=1 -v -run 'TestCLIMCPArityAndRegression|TestStdioFraming' ./cmd/jiwa-cli/...` — **PASS** (`1.144s`), including `> 64 KiB` Corelli XML import (`AC7-01`), CRLF framing (`AC7-02`), blank/whitespace lines (`AC7-03`), EOF without newline (`AC7-04`), interactive `io.Pipe()` flush & silent notification (`AC7-05`), `O(1)` oversized drain recovery (`AC7-06`), fatal stdout write error (`AC7-07`), and `demoAbideWithMe.json` canonical 7-tool order + `diagnosticCount == 0`.
- **Full Go Race Suite:** `go test -race -count=1 ./pkg/core/... ./pkg/mcp/... ./cmd/jiwa-cli/...` — **PASS** (all packages green, `cmd/jiwa-cli` `15.987s`, `pkg/mcp` `5.452s`).
- **Zero-Float Check:** `! grep -rnE '\bfloat(32|64)\b' cmd/jiwa-cli/mcp.go` — **PASS** (`0` matches).
- **Ontology Check:** `bizwf ontology check --json` — **PASS** (`"status":"ok"`, `checked_files: 186`, `diagnostics: null`).
- **Oracle Script:** `./scripts/goal-agent-mcp-oracle.sh` — `BIZWF_ORACLE_METRIC=57.14`, `checks=4/7`. Passed: `check:go-core-zero-regression`, `check:cli-mcp-stdio-jsonrpc`, `check:wasm-mcp-jsonrpc-bridge`, `check:web-typecheck-and-unit-tests`. Remaining 3 failures (`check:llms-and-ai-discovery-files`, `check:e2e-byo-agent-byok-and-rehearse-airgap`, `check:e2e-ghost-diff-and-bar-review-port`) belong to later Epics 2–3.
- **Scope Hygiene:** This domain modified only `cmd/jiwa-cli/{main.go,mcp.go,main_test.go}` and this report. Concurrent Wave 2B (`wasm-mcp-bridge`) files `cmd/jiwa-wasm/{main.go,mcp_bridge.go,protocol_test.go}` were present in the shared workspace and left untouched.
