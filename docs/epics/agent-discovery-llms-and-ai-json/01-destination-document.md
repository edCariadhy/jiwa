# 01. Destination Document — `agent-discovery-llms-and-ai-json`

> **Epic:** `agent-discovery-llms-and-ai-json` (`jiwa` — Goal `agent-mcp-byo-and-review-ports`, `.bizwf/goals/agent-mcp-byo-and-review-ports/charter.md`, Fast-Track Epic 2 of 4)  
> **Workflow Track:** `--type fast` (tightly scoped 3-file static manifest & documentation slice; zero Go or TypeScript code changes)  
> **Classification:** `dev_needed: true` | `fe_needed: false` | `state_diagram_needed: false`

- **Goal:** `agent-mcp-byo-and-review-ports` (`.bizwf/goals/agent-mcp-byo-and-review-ports/charter.md`)
- **Rationale:** Publish the static, offline-safe agentic discovery manifest files (`web/public/llms.txt` and `web/public/ai.json`) and update `README.md` to document the `.jiwa.json` v2.0 AST, typed `Command` contract, `jiwa-cli` subcommands (including `jiwa-cli mcp`), browser WASM MCP bridge (`globalThis.__jiwaMcp.handleMcpRequest`), and all 7 canonical MCP tools shipped in `shared-mcp-engine-cli-and-wasm`. This is a tightly scoped 3-file fast-track epic that immediately flips `check:llms-and-ai-discovery-files` (`4/7 -> 5/7`, `57.14% -> 71.43%`) while preserving 2 epic slots in the 4-epic budget for the coupled BYO-Agent/BYOK + Ghost-Diff + Bar-Review E2E `swe` epic (since checks 6 and 7 in the oracle are jointly gated on all 7 `web/src` testids and `web/e2e/agent-byo-and-review.spec.ts`).

## Target Paths

- `web/public/llms.txt`
- `web/public/ai.json`
- `README.md`

## Verification Criteria

- `web/public/llms.txt` exists, is `>= 200` characters, offline-safe, and clearly documents the `.jiwa.json` v2.0 AST, typed `Command` contract, all 9 `jiwa-cli` subcommands (including `jiwa-cli mcp`), `globalThis.__jiwaMcp.handleMcpRequest` WASM bridge, and all 7 MCP tools (`validate_score`, `lint_score`, `dispatch_commands`, `compile_playback`, `encode_rehearsal_link`, `import_musicxml`, `export_musicxml`).
- `web/public/ai.json` exists, parses as a valid JSON object with top-level `name` and `tools` keys, and mirrors the exact 7 canonical MCP tool names, descriptions, and `inputSchema` definitions in `pkg/mcp/schemas.go` verbatim plus CLI/WASM transport metadata and protocol constants from `pkg/mcp/protocol.go`.
- Neither `web/public/llms.txt` nor `web/public/ai.json` contains any private host paths (`/Users/`, `/home/`) or credential prefixes (`sk-`, `AIza`, `AKIA`) — including in negative examples or warnings.
- `README.md` documents `jiwa-cli mcp`, the browser WASM MCP bridge (`globalThis.__jiwaMcp.handleMcpRequest`), and links to [`web/public/llms.txt`](./web/public/llms.txt) and [`web/public/ai.json`](./web/public/ai.json) without altering unrelated sections.
- `./scripts/goal-agent-mcp-oracle.sh` passes `check:llms-and-ai-discovery-files` alongside the 4 previously passing checks (`5/7 = 71.43%`) with zero regressions in Go core, CLI/WASM MCP, or web typecheck/unit tests.

## Charter Path Guardrails (Hard Proof Gate)

- **Allowed Paths:** `pkg/mcp/**`, `cmd/**`, `web/src/**`, `web/e2e/**`, `web/public/llms.txt`, `web/public/ai.json`, `docs/epics/**`, `README.md`
- **Forbidden Paths:** `scripts/goal-agent-mcp-oracle.sh`, `scripts/goal-verify.sh`, `testdata/corpus/**`, `docs/ontology.cue`
- **Protected Paths:** `.bizwf/goals/**`, `docs/ontology.cue`, `.github/workflows/**`, `Makefile`, `go.mod`, `go.sum`, `scripts/goal-agent-mcp-oracle.sh`, `scripts/goal-verify.sh`
- Any file outside Allowed Paths or matching Forbidden/Protected Paths fails post-epic proof verification.

---

# 01. Destination Document (Fast Track)

## Essential Problem & Outcome

### The Problem
Epic 1 (`shared-mcp-engine-cli-and-wasm`) shipped the pure-Go MCP 2024-11-05 JSON-RPC 2.0 router (`pkg/mcp`) across both `jiwa-cli mcp` (stdio) and `cmd/jiwa-wasm` (`globalThis.__jiwaMcp.handleMcpRequest`), yet external AI agents and developers have no static, machine-readable discovery entrypoint or up-to-date documentation:
1. **Missing Agentic Discovery Manifests:** Neither `web/public/llms.txt` nor `web/public/ai.json` exists, so web crawlers, coding agents, and browser-side BYO-agent workflows cannot discover `jiwa`'s `.jiwa.json` v2.0 AST, typed `Command` contract, `jiwa-cli` subcommands, or MCP tool schemas without reading Go source files.
2. **Stale `README.md` CLI & Agent Docs:** `README.md` currently documents only 3 legacy CLI subcommands (`validate|replay|compile-playback`), omits `jiwa-cli mcp` and the browser WASM MCP bridge, and provides no pointers to the static agent discovery files.

### Target Outcome & Measurable Exit Criteria
Publish `web/public/llms.txt` and `web/public/ai.json` (served statically by Vite/GitHub Pages from `web/public/`) and update `README.md` so both human developers and AI agents can discover and invoke `jiwa`'s deterministic MCP surface at zero server cost, advancing `./scripts/goal-agent-mcp-oracle.sh` from **`4/7` (`57.14%`) to `5/7` (`71.43%`)**.

- **Measurable Exit Criteria:**
  1. **`web/public/llms.txt`:** Plain-text, offline-safe agent guide (`>= 200` chars) documenting:
     - Core architecture invariants (pure-Go rational `Fraction` AST, zero floats, typed `Command` mutations, stateless MCP).
     - `.jiwa.json` v2.0 schema overview (`schemaVersion`, `metadata`, `measureMap`, `parts -> staves -> measures -> voices -> events` with stable IDs and automatic `v1.0 -> v2.0` upgrade).
     - Typed `Command` contract (polymorphic `type` discriminator, atomic batching via `dispatch_commands` up to `1024` commands).
     - All 9 `jiwa-cli` subcommands (`validate`, `replay`, `compile-playback`, `lint`, `import-xml`, `export-xml`, `encode-link`, `decode-link`, `mcp`) and exact `jiwa-cli mcp` stdio JSON-RPC 2.0 invocation.
     - Browser WASM MCP bridge (`globalThis.__jiwaMcp.handleMcpRequest(jsonStr)`) and its stateless isolation from `globalThis.__jiwaCore`.
     - Summary of all 7 canonical MCP tools (`validate_score`, `lint_score`, `dispatch_commands`, `compile_playback`, `encode_rehearsal_link`, `import_musicxml`, `export_musicxml`) and pointer to `./ai.json`.
  2. **`web/public/ai.json`:** Strict, valid JSON object containing:
     - Top-level `"name": "jiwa"`, `"protocol": "mcp"`, `"protocolVersion": "2024-11-05"`, `"serverInfo": { "name": "jiwa-mcp", "version": "0.1.0" }`, `"discovery": { "llmsTxt": "./llms.txt", "aiJson": "./ai.json" }`, `"limits"` (`maxMessageBytes: 33554432`, `maxDispatchCommands: 1024`, `maxMusicXmlBytes: 33554432`, `maxMxlDecodedBytes: 16777216`), and `"transports"` (`stdio` for `jiwa-cli mcp` and `wasm` for `globalThis.__jiwaMcp.handleMcpRequest`).
     - Top-level `"tools"` array mirroring the exact 7 `name`, `description`, and `inputSchema` objects defined in `pkg/mcp/schemas.go` verbatim (preserving `"additionalProperties": false`, nullable types, and numeric bounds).
  3. **`README.md`:** Surgical update to the CLI Usage and Documentation sections documenting `jiwa-cli mcp`, `globalThis.__jiwaMcp.handleMcpRequest`, and relative links to `web/public/llms.txt` and `web/public/ai.json` without modifying unrelated sections.
  4. **Zero-Leak & Zero-Regression Gate:** Zero occurrences of `/Users/`, `/home/`, `sk-`, `AIza`, or `AKIA` in `web/public/llms.txt` or `web/public/ai.json`; `./scripts/goal-agent-mcp-oracle.sh` passes `5/7` checks (`71.43%`).

---

## Falsification & Scope (`dev_needed`)

### Classification Rationale
- **`--type fast`**: Tightly scoped 3-file static manifest & documentation slice (`web/public/llms.txt`, `web/public/ai.json`, `README.md`) with zero Go or TypeScript code changes and no cross-domain architecture work.
- **`dev_needed: true` | `fe_needed: false`**: The 3 target files must be created/updated and verified by the oracle script; no frontend components, styles, or tests are touched.
- **`state_diagram_needed: false`**: Deliberate opt-out. Static discovery files and README updates have no stateful lifecycle, status transitions, or approval gates.

### Anti-Agreement Challenges & Zero-Code Falsification Findings
A zero-code audit of `pkg/mcp/schemas.go`, `pkg/mcp/protocol.go`, `cmd/jiwa-cli/main.go`, `cmd/jiwa-wasm/main.go`, `web/vite.config.ts`, `.github/workflows/deploy.yml`, `README.md`, and `scripts/goal-agent-mcp-oracle.sh` surfaced **five concrete traps** to avoid:

1. **Schema Drift Against `DisallowUnknownFields()` (`pkg/mcp/schemas.go`):**
   - *Empirical finding:* Every tool in `pkg/mcp/schemas.go` enforces `"additionalProperties": false` and decodes arguments via `dec.DisallowUnknownFields()`. Paraphrasing or hand-simplifying schemas in `web/public/ai.json` will cause agents to emit invalid arguments that fail with JSON-RPC `-32602`.
   - *Decision:* Mirror the exact 7 `name`, `description`, and `inputSchema` definitions from `pkg/mcp/schemas.go` verbatim into `web/public/ai.json`.
2. **Negative-Example Substring Trap in Oracle Check 2 (`scripts/goal-agent-mcp-oracle.sh:146-149`):**
   - *Empirical finding:* Check 2 scans `llms_txt + "\n" + json.dumps(ai_obj)` for literal substrings `/Users/`, `/home/`, `sk-`, `AIza`, and `AKIA`. Even a cautionary note like *"never pass `sk-...` keys"* or an example path like `/home/user/score.json` will fail the oracle.
   - *Decision:* Avoid all five literal substrings completely across both files; use relative paths (`./score.jiwa.json`) and neutral wording.
3. **Vite Relative Base & Static Asset Delivery (`web/vite.config.ts`, `.github/workflows/deploy.yml`):**
   - *Empirical finding:* `web/vite.config.ts` sets `base: "./"` and copies `web/public/*` directly into `web/dist/*` for GitHub Pages deployment.
   - *Decision:* Use relative references (`./llms.txt`, `./ai.json`) inside the static manifests so they remain valid across both root-domain and sub-path static deployments with zero network fetches.
4. **Incomplete Legacy CLI List in `README.md` (`cmd/jiwa-cli/main.go:86`):**
   - *Empirical finding:* `README.md:44` lists only `<validate|replay|compile-playback>`, whereas `cmd/jiwa-cli/main.go` implements 9 subcommands: `validate`, `replay`, `compile-playback`, `lint`, `import-xml`, `export-xml`, `encode-link`, `decode-link`, and `mcp`.
   - *Decision:* Document all 9 subcommands accurately in `web/public/llms.txt` and refresh `README.md`'s CLI Usage section cleanly without rewriting unrelated README sections.
5. **Scope Discipline (3-File Fast-Track Boundary):**
   - *Empirical finding:* Editing Go/TS code or adding new test files in this epic is unnecessary to satisfy Check 2 and risks touching files outside the tight fast-track scope.
   - *Decision:* Restrict edits strictly to `web/public/llms.txt`, `web/public/ai.json`, `README.md`, and `docs/epics/agent-discovery-llms-and-ai-json/**`.

### Explicit In-Scope vs. Out-of-Scope Boundaries
- **In Scope:**
  - `web/public/llms.txt` — Static, offline-safe agentic discovery guide.
  - `web/public/ai.json` — Machine-readable MCP manifest mirroring `pkg/mcp/schemas.go` and `pkg/mcp/protocol.go`.
  - `README.md` — Targeted updates to CLI Usage, Agent/MCP Discovery, and Documentation links.
- **Explicitly Out of Scope (Deferred to Epic 3+):**
  - Any edits to `pkg/core/**`, `pkg/mcp/**`, `cmd/**`, `web/src/**`, `web/e2e/**`, `go.mod`, `go.sum`, or protected/forbidden paths.
  - BYO-Agent/BYOK Compose modal, Ghost-Note Diff & A/B Audition, Bar-Level Review & Crop Overlay ports, and `web/e2e/agent-byo-and-review.spec.ts`.

---

## Acceptance & Verification

1. **Manifest & Schema Parity Check:**
   - Parse `web/public/ai.json` with Python/Node JSON parser and verify top-level `name` and `tools` keys, exact 7 tool names, and exact `inputSchema` parity against `pkg/mcp/schemas.go`.
   - Confirm `web/public/llms.txt` is `>= 200` characters and documents `.jiwa.json` v2.0 AST, typed `Command` contract, all 9 `jiwa-cli` subcommands (including `jiwa-cli mcp`), `globalThis.__jiwaMcp.handleMcpRequest`, and all 7 MCP tools.
2. **Privacy & Secret Hygiene Check:**
   - Verify zero occurrences of `/Users/`, `/home/`, `sk-`, `AIza`, or `AKIA` in `web/public/llms.txt` and `web/public/ai.json`.
3. **Static Build & Oracle Gate:**
   - Run `npm --prefix web run build` and verify `web/dist/llms.txt` and `web/dist/ai.json` are emitted cleanly.
   - Run `./scripts/goal-agent-mcp-oracle.sh` and confirm `check:llms-and-ai-discovery-files` passes alongside the 4 previously passing checks (`5/7 = 71.43%`, zero regressions).

---

## Nominated Research Council Experts

```yaml
nominated_personas:
  - mcp-schema-and-contract-auditor      # Verifies exact verbatim parity between web/public/ai.json, pkg/mcp/schemas.go (inputSchema, additionalProperties: false), and pkg/mcp/protocol.go constants
  - agent-discovery-and-docs-specialist  # Reviews web/public/llms.txt and README.md for agent readability, .jiwa.json v2.0 / Command / CLI / WASM accuracy, and zero private-path or credential-prefix leakage
```
