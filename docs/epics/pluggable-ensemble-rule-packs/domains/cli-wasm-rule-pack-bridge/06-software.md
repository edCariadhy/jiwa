# 06. Software — `cli-wasm-rule-pack-bridge` (`pluggable-ensemble-rule-packs`)

> **Epic:** `pluggable-ensemble-rule-packs` (`jiwa` — Wave 2 of 3)  
> **Bounded Domain:** `cli-wasm-rule-pack-bridge`  
> **Upstream Contracts:** [05a-trd-ii.md](./05a-trd-ii.md) | [05b-tasks.md](./05b-tasks.md)  
> **Status:** `in_review` / `ready_for_review`

## Summary

Implemented the Wave 2 CLI and WASM rule-pack bridges against the Wave 1 `pkg/core/lint` APIs merged on `main` (`62018e2`), with zero edits to `pkg/core/**`, `web/**`, `docs/ontology.cue`, or other protected paths.

## Completed Tasks

| Task | Status | Files Touched |
| :--- | :--- | :--- |
| **`CWB-01`** | Done | `cmd/jiwa-cli/main.go` (466 LOC) |
| **`CWB-02`** | Done | `cmd/jiwa-cli/main_test.go` |
| **`CWB-03`** | Done | `cmd/jiwa-wasm/rulepack_bridge.go` (170 LOC), `cmd/jiwa-wasm/protocol.go` (440 LOC) |
| **`CWB-04`** | Done | `cmd/jiwa-wasm/main.go` (223 LOC), `cmd/jiwa-wasm/protocol_test.go` |
| **`CWB-05`** | Done | Verification only |

## Key Implementation Details

- **CLI (`cmd/jiwa-cli/main.go`):**
  - Added 1-method consumer-owned `RulePackCatalog` interface, `LintCLIOptions` value object (`Validate`, `ResolvePack`), and hand-rolled order-independent `parseLintArgs` supporting `--pack`, `--pack=`, `--rules`, `--rules=`, `--`, and bare `-` stdin target (zero `flag.FlagSet`).
  - Defaults to `lint.PackIDChoral` (`"choral"`), caps `--rules -` stdin reads at `lint.MaxRulePackJSONBytes+1`, fails closed with exit `1`, empty `stdout`, and compact `score.DomainError` JSON on `stderr`.
  - Added `writeCompactJSON` with `SetEscapeHTML(false)` and nil-slice normalization so `--pack none` outputs `[]\n` and `TESSITURA_STRAIN` preserves literal `>=`.
- **WASM Bridge (`cmd/jiwa-wasm/rulepack_bridge.go`, `protocol.go`, `main.go`):**
  - Added `MaxRulePackBytes` (`1 MiB`), 2-method `RulePackCatalog` port, `RulePackPayloadPolicy` (`ValidateLength`, `ValidateBytes`), `SetRulePackRequest`/`SetRulePackResponse`, and `RulePackSessionState` (`Active`, `List`, `Reset`, `Apply`, `ResolveOverride`).
  - Wired `BridgeHandler` (`ListRulePacks`, `SetRulePack`, `RejectRulePack`, variadic `Lint(optPackArg ...string)`, `nonNilDiagnostics`, and `NewSession` reset).
  - Enforced strict single-key decoding (`DisallowUnknownFields` + trailing EOF check) and atomic fail-closed active-pack swaps.
  - Added `extractBoundedString` in `cmd/jiwa-wasm/main.go` checking UTF-16 `.length` via `Object(arg)` before Go string copy, and guarded `js.TypeUndefined`/`js.TypeNull` on `lint` and `setRulePack`. Registered `listRulePacks` and `setRulePack` through `register(...)` so `dispose()` releases every `js.Func`.

## Verification Results

- **`go test -race -count=1 ./pkg/core/... ./cmd/...`**: PASS (all 11 packages green; `TestCLILintRulePacks` and `TestWasmProtocolRulePacks` all subtests green).
- **WASM size budget**:
  - Unstripped `GOOS=js GOARCH=wasm go build ./cmd/jiwa-wasm | gzip -c`: **`2,157,153` bytes** (`< 2,621,440` B ceiling).
  - Stripped gzip-9 (`gate2Parity.test.ts`): **`2,097,554` bytes**.
- **`npm --prefix web run test -- src/core-client/__tests__/gate2Parity.test.ts`**: **6/6 PASS** (cold boot `27.80ms`, p95 `2.402ms`, heapDelta `2.03 MB`, full CLI↔WASM byte parity).
- **`bizwf ontology check --json`**: `status: "ok"`, `checked_files: 184`, `diagnostics: null`.
- **`./scripts/goal-rule-packs-oracle.sh`**: **`5/7` PASS (`BIZWF_ORACLE_METRIC=71.43`)** — Checks 1–5 green (`check:cli-lint-pack-flags` and `check:wasm-rule-pack-bridge` passing). Checks 6–7 await Wave 3 (`web-rule-pack-editor-ui`) and Epic 2.
- **File-size ratchets (`<= 500` LOC):** `cmd/jiwa-cli/main.go` (`466`), `cmd/jiwa-wasm/protocol.go` (`440`), `cmd/jiwa-wasm/main.go` (`223`), `cmd/jiwa-wasm/rulepack_bridge.go` (`170`).
- **Scope note:** `.bizwf/goals/.gitignore` and `.bizwf/goals/rule-packs-and-engraved-header/` were pre-existing untracked/modified workspace state prior to this run and were left untouched.
