# 05b. Implementation Task DAG — `core` (`agent-discovery-llms-and-ai-json`)

> **Epic:** `agent-discovery-llms-and-ai-json` (`jiwa` — Goal `agent-mcp-byo-and-review-ports`, Fast-Track Epic 2 of 4, `--type fast`)  
> **Bounded Domain:** `core`  
> **Specifications:** [01-destination-document.md](../../01-destination-document.md) | [docs/ontology.cue](../../../../ontology.cue) | [AGENTS.md](../../../../../AGENTS.md)  
> **Exclusive Write Scope (3 files):** `web/public/ai.json`, `web/public/llms.txt`, `README.md`  
> **Zero-Touch Out-of-Scope & Protected Paths:** `pkg/**`, `cmd/**`, `web/src/**`, `web/e2e/**`, `web/vite.config.ts`, `web/package.json`, `docs/ontology.cue`, `testdata/corpus/**`, `scripts/goal-agent-mcp-oracle.sh`, `scripts/goal-verify.sh`, `.bizwf/goals/**`, `.github/workflows/**`, `Makefile`, `go.mod`, `go.sum`

---

## 1. Execution Order & Dependency DAG Summary

| Task ID | Title | `deps` | Key Deliverables |
| :--- | :--- | :--- | :--- |
| **`DISC-01`** | Author `web/public/ai.json` with Verbatim MCP Tool Schemas & Transport Metadata | `[]` | `web/public/ai.json` mirroring `pkg/mcp/schemas.go` (exact 7 tools & `inputSchema`s) and `pkg/mcp/protocol.go` constants/limits/transports |
| **`DISC-02`** | Author `web/public/llms.txt` Offline-Safe Agent Discovery Guide | `["DISC-01"]` | `web/public/llms.txt` (`>= 200` chars) documenting `.jiwa.json` v2.0 AST, typed `Command` contract, all 9 `jiwa-cli` subcommands, `globalThis.__jiwaMcp.handleMcpRequest`, all 7 MCP tools, and `./ai.json` |
| **`DISC-03`** | Surgical `README.md` Update for CLI Subcommands, MCP Transports & Discovery Links | `["DISC-01", "DISC-02"]` | Updated `### 3. CLI Usage (Optional)` and `## Documentation` sections in `README.md` with zero changes to unrelated sections |
| **`DISC-04`** | Static Build, Scope Guardrail, Ontology & Frozen Oracle Gate (`5/7 = 71.43%`) | `["DISC-03"]` | Verification-only gate confirming Vite static asset emission, `bizwf ontology check`, strict 3-file scope, and `./scripts/goal-agent-mcp-oracle.sh` at `5/7` (`71.43%`) |

---

## 2. Shared Architectural & Craft Guardrails (`AGENTS.md`, `docs/ontology.cue`, `01-destination-document.md`)

1. **Strict 3-File Fast-Track Boundary:** Do **not** modify any Go source (`pkg/**`, `cmd/**`), TypeScript source (`web/src/**`, `web/e2e/**`), build config, or protected/forbidden path. Only `web/public/ai.json`, `web/public/llms.txt`, `README.md`, and `docs/epics/agent-discovery-llms-and-ai-json/**` may be touched.
2. **Exact Schema Parity Against `DisallowUnknownFields()` (`pkg/mcp/schemas.go`):** Every MCP tool rejects unknown keys (`"additionalProperties": false`) via strict Go decoding. Copy all 7 `name`, `description`, and `inputSchema` objects from `pkg/mcp/schemas.go` (`canonicalToolDefinitions()`) verbatim into `web/public/ai.json` — never simplify, omit nullable type unions, or alter bounds.
3. **Zero-Leak Substring Invariant (No Negative Examples):** `scripts/goal-agent-mcp-oracle.sh` scans `web/public/llms.txt` and `web/public/ai.json` for literal substrings `/Users/`, `/home/`, `sk-`, `AIza`, and `AKIA`. Never write any of those five substrings in either file — not even inside security warnings or negative examples. Use relative paths (e.g., `./score.jiwa.json`) and neutral phrasing.
4. **Offline-Safe Relative Discovery URLs (`web/vite.config.ts`):** Vite builds with `base: "./"` and copies `web/public/*` directly into `web/dist/*`. Reference sibling discovery files via relative paths (`./llms.txt`, `./ai.json`) so manifests stay valid on both root-domain and sub-path static deployments with zero external fetches.
5. **Exact Protocol & CLI Truth:** Keep protocol constants (`2024-11-05`, `jiwa-mcp`, `0.1.0`, `33554432`, `1024`, `16777216`), all 9 `jiwa-cli` subcommands (`validate`, `replay`, `compile-playback`, `lint`, `import-xml`, `export-xml`, `encode-link`, `decode-link`, `mcp`), and the WASM bridge signature (`globalThis.__jiwaMcp.handleMcpRequest(jsonStr)`) strictly faithful to `pkg/mcp/protocol.go`, `cmd/jiwa-cli/main.go`, `cmd/jiwa-cli/mcp.go`, and `cmd/jiwa-wasm/main.go`.

---

## 3. Detailed Task Specifications

### `DISC-01` — Author `web/public/ai.json` with Verbatim MCP Tool Schemas & Transport Metadata
- **`deps`:** `[]`
- **`blast_radius`:**
  - `web/public/ai.json` *(new — formatted static JSON manifest served from `web/public/`)*
- **Implementation Requirements:**
  - Create `web/public/ai.json` as a valid, cleanly indented (2-space) UTF-8 JSON object containing these exact top-level fields:
    - `"name": "jiwa"`
    - `"description"`: Concise single-line description of `jiwa`'s deterministic symbolic score AST and stateless MCP tool surface.
    - `"protocol": "mcp"`
    - `"protocolVersion": "2024-11-05"` *(from `pkg/mcp/protocol.go:ProtocolVersion`)*
    - `"serverInfo": { "name": "jiwa-mcp", "version": "0.1.0" }` *(from `pkg/mcp/protocol.go:ServerName`, `ServerVersion`)*
    - `"discovery": { "llmsTxt": "./llms.txt", "aiJson": "./ai.json" }`
    - `"limits"`:
      - `"maxMessageBytes": 33554432` *(`MaxMCPMessageBytes = 32 << 20`)*
      - `"maxDispatchCommands": 1024` *(`MaxDispatchCommands = 1024`)*
      - `"maxMusicXmlBytes": 33554432` *(`MaxMusicXMLBytes = 32 << 20`)*
      - `"maxMxlDecodedBytes": 16777216` *(`MaxMXLDecodedBytes = 16 << 20`)*
    - `"transports"`:
      - `"stdio"`: documents `command: ["jiwa-cli", "mcp"]`, zero extra arguments (fail-closed), newline-delimited JSON-RPC 2.0 on `stdin`/`stdout`, structured errors on `stderr`, and stateless execution.
      - `"wasm"`: documents `entrypoint: "globalThis.__jiwaMcp.handleMcpRequest"`, synchronous `(jsonRequest: string) => string` signature (`""` emitted for notifications, `-32603` when disposed), `33554432`-byte UTF-16/UTF-8 frame cap, and strict stateless isolation from `globalThis.__jiwaCore`.
    - `"tools"`: array of all 7 canonical MCP tools in exact canonical order from `pkg/mcp/schemas.go:canonicalToolDefinitions()`:
      1. `validate_score`
      2. `lint_score`
      3. `dispatch_commands`
      4. `compile_playback`
      5. `encode_rehearsal_link`
      6. `import_musicxml`
      7. `export_musicxml`
      Every entry MUST match `pkg/mcp/schemas.go` verbatim for `name`, `description`, and `inputSchema` (preserving `"additionalProperties": false`, nullable union arrays, `minItems`/`maxItems`, `minimum`/`maximum`, and `required` lists).
  - Verify zero occurrences of `/Users/`, `/home/`, `sk-`, `AIza`, or `AKIA`.
- **`oracle`:**
  ```bash
  python3 - <<'EOF'
  import json, subprocess, sys

  with open("web/public/ai.json", encoding="utf-8") as fh:
      raw = fh.read()
  ai = json.loads(raw)

  assert isinstance(ai, dict), "ai.json root must be object"
  assert ai.get("name") == "jiwa"
  assert ai.get("protocol") == "mcp"
  assert ai.get("protocolVersion") == "2024-11-05"
  assert ai.get("serverInfo") == {"name": "jiwa-mcp", "version": "0.1.0"}
  assert ai.get("discovery") == {"llmsTxt": "./llms.txt", "aiJson": "./ai.json"}
  assert ai.get("limits") == {
      "maxMessageBytes": 33554432,
      "maxDispatchCommands": 1024,
      "maxMusicXmlBytes": 33554432,
      "maxMxlDecodedBytes": 16777216,
  }
  transports = ai.get("transports", {})
  assert "stdio" in transports and "wasm" in transports

  proc = subprocess.run(
      ["go", "run", "./cmd/jiwa-cli", "mcp"],
      input='{"jsonrpc":"2.0","id":1,"method":"tools/list","params":{}}\n',
      text=True,
      capture_output=True,
      check=True,
  )
  live_tools = json.loads(proc.stdout.strip())["result"]["tools"]
  assert ai["tools"] == live_tools, "ai.json tools must match pkg/mcp tools/list verbatim"

  for forbidden in ("/Users/", "/home/", "sk-", "AIza", "AKIA"):
      assert forbidden not in raw, f"forbidden token in ai.json: {forbidden}"
  print(f"DISC-01 OK: {len(ai['tools'])} tools verified verbatim against jiwa-cli mcp")
  EOF
  ```
- **`done_when`:** `web/public/ai.json` parses cleanly, matches live `jiwa-cli mcp` `tools/list` output byte-for-field verbatim across all 7 tools, includes exact protocol/serverInfo/discovery/limits/transports metadata, and contains zero forbidden substrings.

---

### `DISC-02` — Author `web/public/llms.txt` Offline-Safe Agent Discovery Guide
- **`deps`:** `["DISC-01"]`
- **`blast_radius`:**
  - `web/public/llms.txt` *(new — plain-text offline-safe guide served from `web/public/`)*
- **Implementation Requirements:**
  - Create `web/public/llms.txt` (`>= 200` chars, concise and structured for LLM/agent consumption) documenting all six required areas accurately against the live codebase:
    1. **Core Architecture Invariants:** Pure-Go canonical symbolic AST (`pkg/core`), exact rational `Fraction` (`{ "num": int, "den": int }`) beat arithmetic with zero floating-point beats, stable node IDs (`p_*`, `s_*`, `m_*`, `v_*`, `e_*`, `sp_*`), typed `Command` mutations (auto-rest invariants, undo/redo), delegated staff engraving, and stateless zero-server-cost MCP execution.
    2. **`.jiwa.json` v2.0 Schema Overview:** Top-level structure (`schemaVersion: "2.0"`, `nextId`, `metadata: { title, composer }`, `measureMap`, `parts -> staves -> measures -> voices -> events`, `spans`, optional `customTimbres`) and automatic lossless `v1.0 -> v2.0` upgrade on decode.
    3. **Typed `Command` Contract:** Polymorphic `"type"` discriminator (covering core editing commands such as `PutEvent`, `DeleteEvent`, `SetEventPitch`, `TransposeEvent`, `SetEventAccidental`, `SetEventDuration`, `AppendMeasure`, `AppendMeasureAndPutEvent`, `DeleteMeasure`, `SetTimeSignature`, `SetPickupDuration`, `SetKeySignature`, `SetTempo`, `SetMetadata`, `BatchCommand`, ensemble/part/voice/lyric/span/voicing commands, chords, articulations/fermata/ornaments, grace notes/tuplets, repeats/voltas, and instrument/transposition/timbre commands), atomic batching via `dispatch_commands` (`1..1024` commands with full rollback on error), and built-in lint rule packs (`choral`, `strings`, `keyboard`, `none`).
    4. **All 9 `jiwa-cli` Subcommands & Stdio MCP Invocation:** Explicitly list and briefly describe `validate`, `replay`, `compile-playback`, `lint`, `import-xml`, `export-xml`, `encode-link`, `decode-link`, and `mcp`. Document exact `jiwa-cli mcp` invocation (zero extra args, newline-delimited JSON-RPC 2.0 on `stdin`/`stdout`, errors on `stderr`, 32 MiB frame cap) with a minimal `initialize` / `tools/list` / `tools/call` example using relative paths (e.g., `./score.jiwa.json`).
    5. **Browser WASM MCP Bridge:** Document `globalThis.__jiwaMcp.handleMcpRequest(jsonStr)` (synchronous JSON-RPC 2.0 string request -> JSON-RPC 2.0 string response, `""` for notifications, 32 MiB limit, stateless and completely isolated from `globalThis.__jiwaCore` editor session state, `-32603` when disposed).
    6. **Canonical 7 MCP Tools & Manifest Pointer:** Summarize all 7 tools (`validate_score`, `lint_score`, `dispatch_commands`, `compile_playback`, `encode_rehearsal_link`, `import_musicxml`, `export_musicxml`), note strict `"additionalProperties": false` validation and two-tier error semantics (Tier 1 JSON-RPC `-32700..-32603` vs. Tier 2 domain error `isError: true`), and point agents to `./ai.json` for full machine-readable JSON Schemas.
  - Strictly omit all five forbidden substrings (`/Users/`, `/home/`, `sk-`, `AIza`, `AKIA`) everywhere in the file.
- **`oracle`:**
  ```bash
  python3 - <<'EOF'
  with open("web/public/llms.txt", encoding="utf-8") as fh:
      txt = fh.read()

  assert len(txt.strip()) >= 200, "llms.txt must be >= 200 chars"
  required = [
      ".jiwa.json",
      "2.0",
      "Fraction",
      "Command",
      "jiwa-cli",
      "validate",
      "replay",
      "compile-playback",
      "lint",
      "import-xml",
      "export-xml",
      "encode-link",
      "decode-link",
      "jiwa-cli mcp",
      "globalThis.__jiwaMcp.handleMcpRequest",
      "globalThis.__jiwaCore",
      "validate_score",
      "lint_score",
      "dispatch_commands",
      "compile_playback",
      "encode_rehearsal_link",
      "import_musicxml",
      "export_musicxml",
      "./ai.json",
  ]
  missing = [tok for tok in required if tok not in txt]
  assert not missing, f"llms.txt missing required tokens: {missing}"

  for forbidden in ("/Users/", "/home/", "sk-", "AIza", "AKIA"):
      assert forbidden not in txt, f"forbidden token in llms.txt: {forbidden}"
  print(f"DISC-02 OK: llms.txt verified ({len(txt)} chars)")
  EOF
  ```
- **`done_when`:** `web/public/llms.txt` exists, is `>= 200` chars, covers every required AST, Command, CLI, WASM, and MCP topic accurately, points to `./ai.json`, and contains zero forbidden substrings.

---

### `DISC-03` — Surgical `README.md` Update for CLI Subcommands, MCP Transports & Discovery Links
- **`deps`:** `["DISC-01", "DISC-02"]`
- **`blast_radius`:**
  - `README.md` *(modify — surgical update limited to CLI Usage and Documentation sections)*
- **Implementation Requirements:**
  - Update `### 3. CLI Usage (Optional)` in `README.md`:
    - Refresh the usage line from `<validate|replay|compile-playback>` to `<validate|replay|compile-playback|lint|import-xml|export-xml|encode-link|decode-link|mcp> [flags] [path|-]`.
    - Add a concise command snippet showing `go run ./cmd/jiwa-cli mcp` (stateless MCP `2024-11-05` JSON-RPC 2.0 server over stdio) and note the browser WASM MCP bridge (`globalThis.__jiwaMcp.handleMcpRequest`) alongside pointers to `[web/public/llms.txt](./web/public/llms.txt)` and `[web/public/ai.json](./web/public/ai.json)`.
  - Update `## Documentation` in `README.md`:
    - Add bullet links for `[web/public/llms.txt](./web/public/llms.txt)` (static agent discovery guide for `.jiwa.json` v2.0, `Command`, CLI, WASM, and MCP tools) and `[web/public/ai.json](./web/public/ai.json)` (machine-readable MCP `2024-11-05` manifest and tool JSON Schemas).
  - Do **not** alter `## Architecture`, `### Prerequisites`, `### 1. Build the Go WASM Core`, `### 2. Run the Web Editor`, `## Verification & Tests`, `## Contributing`, or `## License`.
- **`oracle`:**
  ```bash
  python3 - <<'EOF'
  import os

  with open("README.md", encoding="utf-8") as fh:
      txt = fh.read()

  required = [
      "## Architecture",
      "## Quick Start",
      "## Verification & Tests",
      "## Contributing",
      "## License",
      "## Documentation",
      "validate|replay|compile-playback|lint|import-xml|export-xml|encode-link|decode-link|mcp",
      "jiwa-cli mcp",
      "globalThis.__jiwaMcp.handleMcpRequest",
      "./web/public/llms.txt",
      "./web/public/ai.json",
  ]
  missing = [tok for tok in required if tok not in txt]
  assert not missing, f"README.md missing required content: {missing}"
  for rel in ("web/public/llms.txt", "web/public/ai.json", "AGENTS.md", "CONTRIBUTING.md", "docs/ROADMAP.md"):
      assert os.path.isfile(rel), f"linked file missing: {rel}"
  print("DISC-03 OK: README.md updated surgically with valid discovery links")
  EOF
  ```
- **`done_when`:** `README.md` documents all 9 CLI subcommands, `jiwa-cli mcp`, `globalThis.__jiwaMcp.handleMcpRequest`, and links to `./web/public/llms.txt` and `./web/public/ai.json`, while preserving all unrelated sections untouched.

---

### `DISC-04` — Static Build, Scope Guardrail, Ontology & Frozen Oracle Gate (`5/7 = 71.43%`)
- **`deps`:** `["DISC-03"]`
- **`blast_radius`:** Verification-only (zero file edits; proves full epic completion prior to `bizwf handoff`).
- **Implementation Requirements:**
  - Build the web bundle (`npm --prefix web run build`) and verify `web/dist/llms.txt` and `web/dist/ai.json` are emitted cleanly and byte-identical to `web/public/llms.txt` and `web/public/ai.json`.
  - Run `bizwf ontology check` and confirm zero diagnostics.
  - Verify `git diff --name-only main` contains zero edits outside `web/public/llms.txt`, `web/public/ai.json`, `README.md`, and `docs/epics/agent-discovery-llms-and-ai-json/**` (zero protected, forbidden, Go, or TypeScript files touched).
  - Run `./scripts/goal-agent-mcp-oracle.sh` (which exits `1` until Epic 3 implements checks 6–7) and verify:
    - `BIZWF_ORACLE_METRIC >= 71.43` (`5/7` passing checks).
    - Zero failures among `check:go-core-zero-regression`, `check:llms-and-ai-discovery-files`, `check:cli-mcp-stdio-jsonrpc`, `check:wasm-mcp-jsonrpc-bridge`, and `check:web-typecheck-and-unit-tests`.
- **`oracle`:**
  ```bash
  npm --prefix web run build && \
  cmp -s web/public/llms.txt web/dist/llms.txt && \
  cmp -s web/public/ai.json web/dist/ai.json && \
  bizwf ontology check && \
  test -z "$(git diff --name-only main -- pkg cmd web/src web/e2e web/vite.config.ts web/package.json docs/ontology.cue testdata/corpus scripts/goal-agent-mcp-oracle.sh scripts/goal-verify.sh .github/workflows Makefile go.mod go.sum)" && \
  (./scripts/goal-agent-mcp-oracle.sh > /tmp/agent-discovery-oracle.out 2>&1 || true) && \
  cat /tmp/agent-discovery-oracle.out && \
  grep -q '^BIZWF_ORACLE_METRIC=' /tmp/agent-discovery-oracle.out && \
  awk -F= '/^BIZWF_ORACLE_METRIC=/{exit !($2 >= 71.43)}' /tmp/agent-discovery-oracle.out && \
  ! grep -qE '^FAIL check:(go-core-zero-regression|llms-and-ai-discovery-files|cli-mcp-stdio-jsonrpc|wasm-mcp-jsonrpc-bridge|web-typecheck-and-unit-tests):' /tmp/agent-discovery-oracle.out && \
  rm -f /tmp/agent-discovery-oracle.out
  ```
- **`done_when`:** `web/dist/llms.txt` and `web/dist/ai.json` match `web/public/*`, `bizwf ontology check` exits `0`, diff scope is strictly limited to the 3 target files + epic docs, and `./scripts/goal-agent-mcp-oracle.sh` reports `checks=5/7` (`BIZWF_ORACLE_METRIC=71.43`) with zero regressions on checks 1–5.
