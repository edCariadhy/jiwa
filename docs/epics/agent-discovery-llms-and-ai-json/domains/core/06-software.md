# 06. Software Implementation — `core` (`agent-discovery-llms-and-ai-json`)

> **Epic:** `agent-discovery-llms-and-ai-json` (`jiwa` — Goal `agent-mcp-byo-and-review-ports`, Fast-Track Epic 2 of 4, `--type fast`)  
> **Bounded Domain:** `core`  
> **Upstream Tasks:** [05b-tasks.md](./05b-tasks.md)  
> **Write Scope Verified:** `web/public/ai.json`, `web/public/llms.txt`, `README.md` (zero Go/TypeScript/protected/forbidden paths modified)

---

## 1. Summary of Changes

| File | Action | Purpose |
| :--- | :--- | :--- |
| `web/public/ai.json` | Created | Static MCP `2024-11-05` machine-readable manifest mirroring `pkg/mcp/protocol.go` constants/limits/transports (`stdio`, `wasm`), relative discovery pointers (`./llms.txt`, `./ai.json`), and all 7 canonical tools from `pkg/mcp/schemas.go` verbatim. |
| `web/public/llms.txt` | Created | Offline-safe plain-text agent discovery guide (`8079` chars) documenting pure-Go architecture invariants, `.jiwa.json` v2.0 AST and `Fraction` timing, typed `Command` contract, all 9 `jiwa-cli` subcommands + `jiwa-cli mcp` stdio framing, `globalThis.__jiwaMcp.handleMcpRequest` browser WASM bridge, all 7 MCP tools, and `./ai.json`. |
| `README.md` | Modified (`+9/-2`) | Surgical update to `### 3. CLI Usage (Optional)` (all 9 subcommands, `jiwa-cli mcp`, `globalThis.__jiwaMcp.handleMcpRequest`) and `## Documentation` (links to `./web/public/llms.txt` and `./web/public/ai.json`). All unrelated sections preserved verbatim. |

## 2. Guardrail & Invariant Compliance

- **Strict 3-file blast radius:** Verified empty diff across `pkg`, `cmd`, `web/src`, `web/e2e`, `web/vite.config.ts`, `web/package.json`, `docs/ontology.cue`, `testdata/corpus`, `scripts/goal-agent-mcp-oracle.sh`, `scripts/goal-verify.sh`, `.github/workflows`, `Makefile`, `go.mod`, and `go.sum`.
- **Schema parity:** All 7 tool definitions (`validate_score`, `lint_score`, `dispatch_commands`, `compile_playback`, `encode_rehearsal_link`, `import_musicxml`, `export_musicxml`) in `web/public/ai.json` match live `go run ./cmd/jiwa-cli mcp` `tools/list` output verbatim, preserving `"additionalProperties": false`, nullable unions, bounds, and `required` arrays.
- **Zero-leak invariant:** Verified zero occurrences of any restricted path or credential prefix inside `web/public/ai.json` and `web/public/llms.txt`.
- **Offline-safe relative URLs:** Sibling manifest references use `./llms.txt` and `./ai.json` compatible with Vite `base: "./"`.
- **Exact codebase fidelity:** Node ID prefixes (`m`, `p`, `s`, `v`, `e`, `t`, `sl`, `dyn`, `hp`, `tup`, `vol`), command discriminators, built-in lint rule packs (`choral`, `strings`, `keyboard`, `none`), and transport limits (`33554432`, `1024`, `16777216`) checked directly against `pkg/core/score/id.go`, `pkg/core/score/command.go`, `pkg/core/lint/rulepack.go`, `pkg/mcp/protocol.go`, `cmd/jiwa-cli/main.go`, `cmd/jiwa-cli/mcp.go`, and `cmd/jiwa-wasm/main.go`.

## 3. Verification Evidence

| Check / Task | Result | Evidence |
| :--- | :--- | :--- |
| `DISC-01` (`web/public/ai.json`) | PASS | `DISC-01 OK: 7 tools verified verbatim against jiwa-cli mcp` |
| `DISC-02` (`web/public/llms.txt`) | PASS | `DISC-02 OK: llms.txt verified (8079 chars)` — all 24 required tokens present, zero forbidden tokens |
| `DISC-03` (`README.md`) | PASS | `DISC-03 OK: README.md updated surgically with valid discovery links` |
| `DISC-04` Vite build & asset parity | PASS | `vite build` succeeded in `590ms`; `cmp -s` confirmed `web/dist/llms.txt` and `web/dist/ai.json` byte-identical to `web/public/*` |
| `DISC-04` Ontology check | PASS | `bizwf ontology check`: `OK ontology check passed (186 files checked)` |
| `DISC-04` Frozen oracle (`./scripts/goal-agent-mcp-oracle.sh`) | PASS (`5/7`) | `BIZWF_ORACLE_METRIC=71.43`, `checks=5/7` (checks 1–5 passing with zero regressions; checks 6–7 pending Epic 3 BYO-agent/ghost-diff/bar-review E2E) |
